import "server-only";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import type { User } from "@/db/schema";
import { HttpError, simulateListingPayment } from "@/lib/auth";
import { MainframeSchema, ProfileSchema } from "@/lib/profile";
import { createDraft, submitDraft, listVersionsForOwner } from "@/lib/rooms";
import { renderRoomPreview } from "@/lib/render-preview";
import { sanitizeSvg, SvgRejected } from "@/lib/svg-sanitize";
import { MCP_TOOL_EXTENSIONS } from "@/extensions/mcp-registry";
import { freshUser, getOwnDraft, getStatus, roomBrief, STATUS_MEANING, summarizeVersion, urls, worldSnapshot } from "./agent-service";
import { EXAMPLE_BRAND, EXAMPLE_ROOM } from "./example-room";
import { KIT_IDS, KIT_SAMPLE_NAMES, listKits, renderKit, suggestKit, type KitId } from "@/lib/room-kits";
import { kitThumbnail } from "@/lib/room-kits/thumb";
import { getBrandImport, runBrandImport } from "@/lib/brand-import/service";
import { withBuildLog } from "@/features/agents/server/mcp-log";

const SERVER_INSTRUCTIONS = `Vibe Tribe is a premium business district on an isometric map: every brand (a law firm, a bank, a florist, a creator, a SaaS) owns one square plot with its own pavilion. The district is neutral; the brand supplies the colour. You are building the room for the account you are linked to.
Fastest path: get_status -> (if unpaid, ask the owner, then simulate_listing_payment) -> import_brand { url } if they have a website (confirm the proposal) -> get_room_brief -> interview the owner for the rest -> list_room_kits -> create_room_from_kit { importId, profile } -> show the owner -> submit_for_review.
Custom path: ... -> design an SVG room on the 512x512 template -> preview_room (you get a PNG back; look at it and fix issues) -> create_room_draft -> show the owner -> submit_for_review.
Drafts are private until an admin approves them. Never invent facts, metrics or contact details about the owner's business: ask.`;

/* --------------------------------- results --------------------------------- */

const text = (t: string): CallToolResult => ({ content: [{ type: "text", text: t }] });
const json = (label: string, data: unknown): CallToolResult => ({
  content: [{ type: "text", text: `${label}\n\n${JSON.stringify(data, null, 2)}` }],
});

function formatIssues(issues: { path: PropertyKey[]; message: string }[]): string {
  return issues
    .slice(0, 12)
    .map((i) => `- ${i.path.map(String).join(".") || "(root)"}: ${i.message}`)
    .join("\n");
}

/** Turn any thrown error into a tool error that tells the agent exactly what to do next. */
export function toolError(e: unknown, origin: string): CallToolResult {
  const u = urls(origin);
  let msg: string;
  if (e instanceof HttpError) {
    switch (e.status) {
      case 402:
        msg = `${e.message}\nNext step: ask the owner whether they want to pay the one-time $10 listing fee (simulated in this demo, no real money). If they say yes, call simulate_listing_payment with confirm=true, then retry this tool.`;
        break;
      case 403:
        msg = `${e.message}\nNext step: this account has no registered agent connection yet. Reconnect the MCP server (OAuth) or use an API key from ${u.dashboard}, then retry.`;
        break;
      case 400:
        // feature tools (launches, showcase, polls…) share this handler: only point at the SVG rules for art errors
        msg = /svg|png|art\b|mainframe/i.test(e.message)
          ? `${e.message}\nNext step: fix the SVG to follow the template rules (get_room_brief -> artRules): root <svg>, no <script>/<foreignObject>/event handlers, no external URLs (only #ids and data:image/ URIs). Dry-run it with preview_room { svg } before saving.`
          : `${e.message}\nNext step: fix that argument and call the tool again.`;
        break;
      case 404:
        msg = /draft|version/i.test(e.message) ? `${e.message}\nNext step: call list_my_drafts to see the version ids (ver_...) on this account.` : e.message;
        break;
      case 409:
        msg = /^Version is /.test(e.message)
          ? `${e.message}\nNext step: only versions in "draft" or "changes_requested" can be submitted. Call list_my_drafts to see each version's status.`
          : e.message;
        break;
      default:
        msg = e.message;
    }
  } else if (e instanceof SvgRejected) {
    msg = `SVG rejected: ${e.message}\nNext step: fix the SVG (see get_room_brief -> artRules) and try again.`;
  } else if (e instanceof z.ZodError) {
    msg = `Some fields are invalid:\n${formatIssues(e.issues)}\nNext step: fix these fields (ask the owner if you are missing facts) and call the tool again. get_room_brief -> profile.schema has the full contract.`;
  } else {
    console.error("[mcp] tool failed", e);
    msg = "Something went wrong on the Vibe Tribe server. Try again in a moment; if it keeps failing, use the REST API or the dashboard.";
  }
  return { isError: true, content: [{ type: "text", text: msg }] };
}

/* ---------------------------------- server --------------------------------- */

export function createMcpServer(authUser: User, origin: string): McpServer {
  const server = new McpServer(
    { name: "vibe-tribe", title: "Vibe Tribe", version: "1.0.0", websiteUrl: urls(origin).docs },
    { instructions: SERVER_INSTRUCTIONS, capabilities: { tools: {}, prompts: {} } },
  );
  // F-4: every write tool call lands in the owner's private live build log (dashboard -> Live build)
  withBuildLog(server, authUser.id);
  const u = urls(origin);
  const me = () => freshUser(authUser.id);
  const safe =
    <A,>(fn: (args: A) => Promise<CallToolResult>) =>
    async (args: A): Promise<CallToolResult> => {
      try {
        return await fn(args);
      } catch (e) {
        return toolError(e, origin);
      }
    };

  /* get_status */
  server.registerTool(
    "get_status",
    {
      title: "Get my Vibe Tribe status",
      description:
        "Start here. Returns who you are linked as, whether the $10 listing membership is paid, whether the agent connection is registered, the owner's room (placed on the map or not), every room version with its review status, and the exact next steps (including the owner's dashboard URL). Call it again whenever you are unsure what to do next.",
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    safe(async () => {
      const s = await getStatus(await me(), origin);
      const head = [
        `Linked account: ${s.account.displayName} (@${s.account.username})`,
        `Membership paid: ${s.membershipPaid ? "yes" : "NO"}   Agent connected: ${s.agentConnected ? "yes" : "no"}   Can build: ${s.canBuild ? "yes" : "no"}`,
        s.room ? `Room: ${s.room.slug} ${s.room.placed ? `(live at grid ${s.room.grid?.x},${s.room.grid?.y})` : "(not on the map yet)"}` : "Room: none yet",
        "",
        "Next steps:",
        ...s.nextSteps.map((n) => `- ${n}`),
        "",
        `Owner dashboard: ${u.dashboard}`,
      ].join("\n");
      return json(head, s);
    }),
  );

  /* simulate_listing_payment */
  server.registerTool(
    "simulate_listing_payment",
    {
      title: "Pay the $10 listing fee (simulated)",
      description:
        "Simulates the one-time $10 Vibe Tribe listing fee for the linked account. NO real money moves: this is a hackathon demo. Building a room is locked until this is paid. ONLY call this after the owner has explicitly said yes to paying the listing fee in this conversation; never call it on your own initiative. Set confirm=true to record that they agreed.",
      inputSchema: { confirm: z.boolean().describe("true only if the owner explicitly agreed to the simulated $10 listing fee") },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    safe(async ({ confirm }: { confirm: boolean }) => {
      if (!confirm) return { isError: true, content: [{ type: "text", text: "Not paid. Ask the owner first; call again with confirm=true once they agree." }] };
      const user = await me();
      if (user.membershipPaidAt) return text(`Already paid on ${user.membershipPaidAt.toISOString().slice(0, 10)}. You can build: call get_room_brief next.`);
      await simulateListingPayment(user.id);
      return text("Simulated $10 listing fee recorded (no real money moved). Membership is active. Next: get_room_brief, then interview the owner.");
    }),
  );

  /* get_room_brief */
  server.registerTool(
    "get_room_brief",
    {
      title: "Get the room brief (template, rules, profile questions)",
      description:
        "Everything needed to design a room: the 512x512 canvas, the 2:1 isometric floor diamond and an iso coordinate helper, the art rules, the colour palette, the mainframe hotspot contract, the profile JSON schema, the interview questions to ask the owner, a complete example SVG room (rendered as an image), and the PDF brief URL. Read it before designing. Ask the owner the profile questions a couple at a time; never invent facts, numbers or contact details.",
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    safe(async () => {
      const brief = roomBrief(origin);
      const q = brief.profile.questions.map((x) => `- ${x.field}${x.required ? " (required)" : ""}: ${x.ask}`).join("\n");
      const summary = [
        "ROOM BRIEF",
        `FASTEST PATH: ${brief.fastestPath.how}`,
        "",
        `Look: ${brief.look.summary}`,
        `Night: ${brief.look.night}`,
        `Day: ${brief.look.day}`,
        `Do: ${brief.look.do.join("; ")}. Avoid: ${brief.look.avoid.join("; ")}.`,
        `Brand kit: ${brief.brandKit.what} ${brief.brandKit.useInArt}`,
        "",
        `Canvas ${brief.canvas.width}x${brief.canvas.height}, transparent. Floor diamond: ${brief.floor.polygon}.`,
        `Iso helper: ${brief.isoHelper}`,
        "",
        "Art rules:",
        ...brief.artRules.map((r) => `- ${r}`),
        "",
        "Ask the owner (a couple at a time):",
        q,
        "",
        `PDF brief for the owner: ${brief.links.pdfBrief}`,
        "The example room below is rendered in the preview image; its full SVG and mainframe are in the JSON.",
      ].join("\n");
      const content: CallToolResult["content"] = [{ type: "text", text: summary }];
      try {
        const pv = await renderRoomPreview({ art: { kind: "svg", svg: EXAMPLE_ROOM.svg }, mainframe: EXAMPLE_ROOM.mainframe, label: "EXAMPLE", title: "Lumen Studio (example)", brand: EXAMPLE_BRAND.primary });
        content.push({ type: "image", data: pv.png.toString("base64"), mimeType: "image/png" });
      } catch (e) {
        console.error("[mcp] example preview failed", e);
      }
      content.push({ type: "text", text: JSON.stringify(brief, null, 2) });
      return { content };
    }),
  );

  /* get_world */
  server.registerTool(
    "get_world",
    {
      title: "See the live world map",
      description:
        "Lists the rooms that are live on the Vibe Tribe map (name, category, tagline, grid position) and the open slots next to them. Use it to mention neighbours to the owner or to pick a style that stands out.",
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    safe(async () => {
      const w = await worldSnapshot(origin);
      const lines = w.rooms.map((r) => `- ${r.name} (${r.category}) at ${r.grid.x},${r.grid.y}: ${r.tagline}`).join("\n");
      return json(`${w.rooms.length} live rooms around Tribe Center:\n${lines}\n\nOpen slots: ${w.openSlots.map((s) => `(${s.x},${s.y})`).join(" ")}`, w);
    }),
  );

  /* preview_room */
  server.registerTool(
    "preview_room",
    {
      title: "Preview a room (returns an image)",
      description:
        "Renders a room to PNG and returns it as an IMAGE so you can see it: the art standing on the world's night plinth (dark glass with a light edge in the brand colour), dim neighbour plots, and the mainframe hotspot outlined in teal. Also runs template checks (transparent background, nothing below the floor, floor filled, mainframe box wraps something) and lists what to fix. Pass either { svg, mainframe, brand } to dry-run without saving, or { versionId } to preview a saved draft (its profile.brand colours the edge). Use it after every significant change, before create_room_draft and before submit_for_review.",
      inputSchema: {
        versionId: z.string().optional().describe("A saved version id (ver_...) from create_room_draft or list_my_drafts"),
        svg: z.string().optional().describe("Raw SVG to dry-run (not saved)"),
        mainframe: MainframeSchema.optional().describe("Mainframe bounding box for the dry-run { x, y, w, h } in canvas px"),
        title: z.string().max(60).optional().describe("Optional business name to label the preview"),
        brand: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional().describe("Brand primary colour #RRGGBB for the plinth light edge (defaults to gold #F2C06B)"),
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    safe(async (args: { versionId?: string; svg?: string; mainframe?: z.infer<typeof MainframeSchema>; title?: string; brand?: string }) => {
      let preview;
      let caption: string;
      if (args.versionId) {
        const { version } = await getOwnDraft(await me(), args.versionId);
        const art = version.artKind === "png" && version.artPng ? { kind: "png" as const, png: version.artPng } : { kind: "svg" as const, svg: version.artSvg ?? "" };
        preview = await renderRoomPreview({ art, mainframe: version.mainframe, label: `${version.status.replace("_", " ").toUpperCase()} · v${version.version}`, title: version.profile.name, brand: version.profile.brand?.primary });
        caption = `Preview of ${version.profile.name} v${version.version} (${version.id}), status: ${version.status}.`;
      } else if (args.svg) {
        const clean = sanitizeSvg(args.svg);
        preview = await renderRoomPreview({ art: { kind: "svg", svg: clean }, mainframe: args.mainframe ?? null, label: "DRY RUN", title: args.title, brand: args.brand });
        caption = `Dry-run preview (not saved).${args.mainframe ? "" : " Tip: pass mainframe { x, y, w, h } to check the hotspot too."}`;
      } else {
        return { isError: true, content: [{ type: "text", text: "Pass either versionId (a saved draft) or svg (+ mainframe) to dry-run." }] };
      }
      const checks = preview.warnings.length ? `Fix before submitting:\n${preview.warnings.map((w) => `- ${w}`).join("\n")}` : "Template checks passed: transparent background, nothing below the floor, floor filled, mainframe box wraps the art.";
      return {
        content: [
          { type: "image", data: preview.png.toString("base64"), mimeType: "image/png" },
          { type: "text", text: `${caption}\n${checks}\nLook at the image critically: does it read as a premium branded pavilion or storefront, is the business obvious at a glance, is the name on a sign in the brand colour, is the mainframe clear? Static render: CSS/SMIL animation is not shown here but plays on the map.` },
        ],
      };
    }),
  );

  /* list_room_kits */
  server.registerTool(
    "list_room_kits",
    {
      title: "List room kits (fastest path)",
      description:
        "The fastest way to a premium room: ready-made branded glass pavilions, one per industry (office, shop, cafe, studio, clinic, showroom, workshop). Returns each kit with what it suits and a preview image. Pick the kit that fits the owner's business, ask for their brand colours (and logo if they have one), then call create_room_from_kit. No drawing needed. Pass brand to see the previews in the owner's colours.",
      inputSchema: {
        brand: z.object({ primary: z.string().regex(/^#[0-9a-fA-F]{6}$/), accent: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional() }).optional().describe("Optional brand colours to tint the previews"),
        name: z.string().max(60).optional().describe("Optional business name to put on the preview signs"),
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    safe(async ({ brand, name }: { brand?: { primary: string; accent?: string }; name?: string }) => {
      const kits = listKits();
      const content: CallToolResult["content"] = [
        {
          type: "text",
          text: `${kits.length} room kits. Each is a branded glass pavilion on the 512x512 template: brand-colour wall with the name sign, glass front, industry furniture, and a kiosk as the mainframe. Use create_room_from_kit { kit, profile } (profile.brand colours the room).

${kits.map((k) => `- ${k.id}: ${k.description} Suits: ${k.industries.join(", ")}.`).join("\n")}`,
        },
      ];
      const pngs = await Promise.all(
        kits.map((k) => {
          const sample = KIT_SAMPLE_NAMES[k.id as KitId];
          return kitThumbnail(k.id, brand ?? null, { name: name || sample.name, category: name ? undefined : sample.category }, 224, "#10151D");
        }),
      );
      kits.forEach((k, i) => {
        content.push({ type: "text", text: `Kit "${k.id}" (${k.name}):` });
        content.push({ type: "image", data: pngs[i].toString("base64"), mimeType: "image/png" });
      });
      return { content };
    }),
  );

  /* import_brand */
  server.registerTool(
    "import_brand",
    {
      title: "Import a brand from a website",
      description:
        "Type your website, get your building. Fetches the owner's public homepage and PROPOSES a brand kit: business name, tagline, primary + accent colours, a square logo, a building spec (style, floors, rooftop, facade colours) and the best room kit. Nothing is saved. Show the owner the proposal, confirm or adjust it with them, then pass the returned importId to create_room_from_kit (the logo comes along automatically). Works with company sites and with YouTube/GitHub profile pages. Rate limit: 10 per minute.",
      inputSchema: { url: z.string().min(3).max(2000).describe("The business website, e.g. breezedeploy.dev or https://www.youtube.com/@channel") },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    safe(async ({ url }: { url: string }) => {
      const r = await runBrandImport(await me(), url);
      const content: CallToolResult["content"] = [];
      const lines = [
        `Brand import from ${r.url} (confidence: ${r.confidence}). importId: ${r.importId}`,
        `Name: ${r.profile.name}`,
        r.profile.tagline ? `Tagline: ${r.profile.tagline}` : "Tagline: (none found; ask the owner)",
        `Category: ${r.profile.category}  ->  room kit "${r.kit}", building ${r.building.style} (${r.building.floors} floors, ${r.building.rooftop} rooftop)`,
        `Colours: primary ${r.brand.primary} (${r.sources.primary ?? "default"}), accent ${r.brand.accent} (${r.sources.accent ?? "default"})`,
        `Logo: ${r.brand.logo ? `found (${r.sources.logo}), shown below` : "none found; ask the owner for an SVG/PNG"}`,
        ...(r.warnings.length ? ["", "Warnings:", ...r.warnings.map((w) => `- ${w}`)] : []),
        "",
        "This is a proposal: confirm it with the owner, ask for the missing required profile fields (ownerName, country, story, cta), then call create_room_from_kit { importId, profile } (leave brand.logo out; it is taken from the import).",
      ];
      content.push({ type: "text", text: lines.join("\n") });
      if (r.brand.logo) content.push({ type: "image", data: r.brand.logo.split(",")[1], mimeType: "image/png" });
      const { logo: _logo, ...brandNoLogo } = r.brand;
      void _logo;
      content.push({ type: "text", text: JSON.stringify({ importId: r.importId, profile: r.profile, brand: { ...brandNoLogo, logo: r.brand.logo ? "(stored with the import)" : undefined }, building: { ...r.building }, kit: r.kit, suggestions: r.suggestions }, null, 2) });
      return { content };
    }),
  );

  /* create_room_from_kit */
  server.registerTool(
    "create_room_from_kit",
    {
      title: "Create a room from a kit (no drawing)",
      description:
        "Builds a polished, on-brand room from a kit and saves it as a PRIVATE draft (source mcp): the kit's pavilion in profile.brand.primary / accent, the business name (and the logo) on the sign, and the kiosk mainframe already declared. Returns the version id and a preview IMAGE. If the owner has a website, call import_brand first and pass its importId: the imported logo, colours, building and kit fill anything you leave out (no need to copy the logo). Fill the profile with the owner's real answers (get_room_brief has the questions). Omit kit to pick one from profile.category. Set dryRun=true to see the result without saving. Then show the owner and call submit_for_review.",
      inputSchema: {
        kit: z.enum(KIT_IDS as [KitId, ...KitId[]]).optional().describe("office | shop | cafe | studio | clinic | showroom | workshop (see list_room_kits)"),
        profile: ProfileSchema.describe("The public business profile, including brand { primary, accent?, logo? }"),
        dryRun: z.boolean().optional().describe("true = preview only, do not save"),
        importId: z.string().max(40).optional().describe("From import_brand: fills brand.logo/colours, building and the kit when you leave them out"),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    safe(async (args: { kit?: KitId; profile: z.infer<typeof ProfileSchema>; dryRun?: boolean; importId?: string }) => {
      let importedKit: KitId | undefined;
      if (args.importId) {
        const imp = await getBrandImport(await me(), args.importId);
        if (!imp) return { isError: true, content: [{ type: "text", text: `No brand import ${args.importId} on this account in the last 24 h. Call import_brand { url } again.` }] };
        args.profile = {
          ...args.profile,
          brand: { ...imp.brand, ...(args.profile.brand ?? {}), logo: args.profile.brand?.logo ?? imp.brand.logo },
          building: args.profile.building ?? ProfileSchema.shape.building.parse(imp.building),
          website: args.profile.website ?? imp.profile.website,
        };
        importedKit = imp.kit as KitId;
      }
      const kitId = args.kit ?? importedKit ?? suggestKit(args.profile.category);
      const { svg, mainframe } = renderKit(kitId, args.profile.brand ?? null, { name: args.profile.name, category: args.profile.category });
      const brandColor = args.profile.brand?.primary;
      if (args.dryRun) {
        const pv = await renderRoomPreview({ art: { kind: "svg", svg: sanitizeSvg(svg) }, mainframe, label: `KIT · ${kitId.toUpperCase()}`, title: args.profile.name, brand: brandColor });
        return { content: [{ type: "image", data: pv.png.toString("base64"), mimeType: "image/png" }, { type: "text", text: `Dry run of the "${kitId}" kit for ${args.profile.name} (not saved). Call again without dryRun to save it as a private draft.` }] };
      }
      const { room, version } = await createDraft(await me(), { source: "mcp", profile: args.profile, mainframe, art: { kind: "svg", svg } });
      const pv = await renderRoomPreview({ art: { kind: "svg", svg: version.artSvg ?? svg }, mainframe: version.mainframe, label: `DRAFT · v${version.version}`, title: version.profile.name, brand: version.profile.brand?.primary });
      return {
        content: [
          { type: "image", data: pv.png.toString("base64"), mimeType: "image/png" },
          {
            type: "text",
            text: `Saved private draft v${version.version} of "${version.profile.name}" from the "${kitId}" kit (versionId ${version.id}, room ${room.slug}).
${pv.warnings.length ? `Checks: ${pv.warnings.join(" ")}` : "Template checks passed."}
Next: show the owner this preview. Different colours or kit? Call again (a new draft is created). When they are happy, call submit_for_review { versionId: "${version.id}" }. Dashboard: ${u.dashboard}

${JSON.stringify(summarizeVersion(version, origin), null, 2)}`,
          },
        ],
      };
    }),
  );

  /* create_room_draft */
  server.registerTool(
    "create_room_draft",
    {
      title: "Save the room as a private draft",
      description:
        "Saves the owner's room as a new PRIVATE draft version (only the owner and admins can see it): { profile, mainframe, svg }. The profile is shown when visitors tap the mainframe; fill it with the owner's real answers only, including profile.brand { primary, accent?, logo? } (the world uses it for the sign glow, plinth edge and profile card). The mainframe is the bounding box { x, y, w, h } of the computer/screen in your SVG, in 512x512 canvas px. Returns the version id and links. Afterwards call preview_room { versionId } and, once the owner approves, submit_for_review.",
      inputSchema: {
        profile: ProfileSchema.describe("The public business profile (see get_room_brief -> profile.schema)"),
        mainframe: MainframeSchema.describe("Mainframe hotspot bounding box in canvas px"),
        svg: z.string().min(20).describe("The room art: a 512x512 SVG on the isometric template"),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    safe(async (args: { profile: unknown; mainframe: unknown; svg: string }) => {
      const { room, version } = await createDraft(await me(), { source: "mcp", profile: args.profile, mainframe: args.mainframe, art: { kind: "svg", svg: args.svg } });
      const d = summarizeVersion(version, origin);
      return json(
        `Saved private draft v${version.version} of "${version.profile.name}" (versionId ${version.id}, room ${room.slug}).\nNext: call preview_room { versionId: "${version.id}" } and show the owner. When they are happy, call submit_for_review. The owner can also see it at ${u.dashboard}.`,
        d,
      );
    }),
  );

  /* list_my_drafts */
  server.registerTool(
    "list_my_drafts",
    {
      title: "List my room versions",
      description: "Lists every version of the owner's room, newest first, with status (draft, submitted, approved, changes_requested, superseded), source and any admin note.",
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    safe(async () => {
      const versions = await listVersionsForOwner(authUser.id);
      if (!versions.length) return text("No room versions yet. Call get_room_brief and start with the owner interview.");
      const lines = versions.map((v) => `- v${v.version} ${v.id}: ${v.status} (${STATUS_MEANING[v.status]}), source ${v.source}${v.adminNote ? `, admin note: "${v.adminNote}"` : ""}`);
      return json(lines.join("\n"), versions.map((v) => summarizeVersion(v, origin)));
    }),
  );

  /* submit_for_review */
  server.registerTool(
    "submit_for_review",
    {
      title: "Submit a draft for admin review",
      description:
        "Submits a draft (or a version that had changes requested) to the admin review queue. Only call this after the owner has seen the preview and agreed. An admin then approves it onto the world map or sends it back with a note.",
      inputSchema: { versionId: z.string().describe("The draft's version id (ver_...)") },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    safe(async ({ versionId }: { versionId: string }) => {
      const v = await submitDraft(await me(), versionId);
      return json(`Submitted v${v.version} (${v.id}) for review. An admin will approve it onto the map or send it back with a note. Check with get_review_status; the owner can follow along at ${u.dashboard}.`, summarizeVersion(v, origin));
    }),
  );

  /* get_review_status */
  server.registerTool(
    "get_review_status",
    {
      title: "Check review status",
      description: "Returns the review status and any admin note for a version (defaults to the newest one). If changes were requested, read the note, fix the room, create a new draft and submit again.",
      inputSchema: { versionId: z.string().optional().describe("Version id; omit for the latest version") },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    safe(async ({ versionId }: { versionId?: string }) => {
      const user = await me();
      let v;
      if (versionId) v = (await getOwnDraft(user, versionId)).version;
      else v = (await listVersionsForOwner(user.id))[0];
      if (!v) return text("No room versions yet. Start with get_room_brief.");
      const note = v.adminNote ? `\nAdmin note: "${v.adminNote}"` : "";
      return json(`v${v.version} (${v.id}) is ${v.status}: ${STATUS_MEANING[v.status]}.${note}`, summarizeVersion(v, origin));
    }),
  );

  /* feature-lane tools */
  for (const ext of MCP_TOOL_EXTENSIONS) {
    try {
      const schemaObj = z.object(ext.inputShape as z.ZodRawShape);
      server.registerTool(
        ext.name,
        { description: ext.description, inputSchema: schemaObj },
        safe(async (args: Record<string, unknown>) => {
          const result = await ext.handler({ user: await me(), origin }, args);
          return text(typeof result === "string" ? result : JSON.stringify(result, null, 2));
        }),
      );
    } catch (e) {
      console.error(`[mcp] could not register extension tool ${ext.name}`, e);
    }
  }

  /* prompt: build_my_room */
  server.registerPrompt(
    "build_my_room",
    {
      title: "Build my Vibe Tribe room",
      description: "Walks you through interviewing the owner, designing the SVG room, previewing, fixing, saving a private draft and submitting it for review.",
      argsSchema: { business: z.string().optional().describe("Business name, if you already know it") },
    },
    ({ business }) => ({
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text: `Build my room on Vibe Tribe${business ? ` for "${business}"` : ""}.

Follow these steps with the vibetribe tools:
1. Call get_status. If membership is unpaid, ask me whether to pay the simulated $10 listing fee (no real money) and only then call simulate_listing_payment with confirm=true.
2. If I have a website, call import_brand with it and show me the proposed name, colours, logo, building and kit; ask me to confirm. Then call get_room_brief and read the look, the brand kit and the profile questions.
3. Interview me with the profile questions, two or three at a time. Use only my answers; never invent numbers, quotes or contact details. Required: name, tagline, ownerName, category, country, story, cta (label + URL).
4. Ask for my brand colours (primary hex, optional accent) and logo if I have one. FASTEST: call list_room_kits, suggest the kit that fits my business (or the one import_brand proposed), and build it with create_room_from_kit { kit, profile, importId } (skip to step 6's preview). Or, if I want something custom, design a 512x512 SVG room on the 2:1 isometric floor diamond as a premium branded pavilion or storefront in a business district (not a game): clean architecture, glass, warm interior light, furniture for my industry, my name on a sign in my brand colour, and a mainframe (computer/terminal/screen visitors tap, screen in #72C6BD). Light from the upper left, shadows down-right, transparent background, nothing drawn below the floor. Subtle motion is welcome (a glow breathing, light sweeping across glass).
5. Call preview_room with { svg, mainframe, brand } and look at the image. Fix every reported check and anything that looks off, then preview again.
6. Custom path: call create_room_draft { profile, mainframe, svg }, then preview_room { versionId }. Either way, show me the result.
7. When I say it's good, call submit_for_review and tell me where to follow it (${u.dashboard}).`,
          },
        },
      ],
    }),
  );

  return server;
}
