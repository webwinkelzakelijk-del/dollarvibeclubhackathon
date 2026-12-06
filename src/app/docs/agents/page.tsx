import type { Metadata } from "next";
import { headers } from "next/headers";
import { getOrigin } from "@/lib/oauth";
import { CopyButton } from "./copy-button";
import { SiteHeader } from "@/components/ui/SiteHeader";
import "@/components/ui/ui.css";
import { KIT_SAMPLE_NAMES, listKits, type KitId } from "@/lib/room-kits";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Connect your agent · Vibe Tribe",
  description: "Connect Claude Code, Codex or Gemini CLI to Vibe Tribe over MCP, or use the REST API with an API key, and let your agent build your room.",
};

export default async function AgentDocs() {
  const origin = getOrigin(await headers());
  const mcp = `${origin}/api/mcp`;

  const claude = `claude mcp add --transport http vibetribe ${mcp}`;
  const codexAdd = `codex mcp add vibetribe --url ${mcp}`;
  const codexLogin = `codex mcp login vibetribe`;
  const geminiAdd = `gemini mcp add --transport http vibetribe ${mcp}`;
  const geminiJson = `{
  "mcpServers": {
    "vibetribe": {
      "httpUrl": "${mcp}"
    }
  }
}`;
  const prompt = "Use the vibetribe tools to build my room on Vibe Tribe. Interview me first.";

  const claudeKey = `claude mcp add --transport http vibetribe ${mcp} \\
  --header "Authorization: Bearer vt_live_YOUR_KEY"`;
  const codexKey = `export VIBETRIBE_API_KEY=vt_live_YOUR_KEY
codex mcp add vibetribe --url ${mcp} --bearer-token-env-var VIBETRIBE_API_KEY`;
  const geminiKey = `{
  "mcpServers": {
    "vibetribe": {
      "httpUrl": "${mcp}",
      "headers": { "Authorization": "Bearer vt_live_YOUR_KEY" }
    }
  }
}`;

  const roomGet = `curl -s $BASE/api/space/room -H "Authorization: Bearer $VT"   # spec + catalog (62 items, themes, templates)`;
  const roomPut = `curl -s -X PUT $BASE/api/space/room -H "Authorization: Bearer $VT" -H "Content-Type: application/json" \
  -d '{"save": true, "spec": {"theme": "warm-wood", "lighting": {"preset": "warm-lounge", "strips": "gold"},
       "signage": [{"at": "lobby", "kind": "text", "style": "gold"}],
       "items": [{"id": "bar", "kind": "coffee-bar", "x": 6, "z": 0, "tint": "brand"},
                 {"id": "tv", "kind": "screen", "x": 2, "z": 0,
                  "media": {"kind": "product", "title": "House blend", "price": "$14", "url": "https://example.com"}}],
       "ambience": {"particles": "fireflies", "music": "home"}, "door": "ring"}}'`;
  const roomTemplate = `curl -s -X POST $BASE/api/space/room -H "Authorization: Bearer $VT" -H "Content-Type: application/json" \
  -d '{"action": "preset", "preset": "cafe"}'   # agency | creator | saas | cafe | gallery | game | shop | fintech`;

  const kits = listKits();
  const kitCurl = `curl -s -X POST ${origin}/api/v1/drafts \\
  -H "Authorization: Bearer $VT" -H "Content-Type: application/json" \\
  -d '{"kit": "cafe", "profile": {"name": "Bean & Byte", "tagline": "Specialty coffee, fast wifi.",
       "ownerName": "Sam", "category": "Coffee", "country": "Belgium",
       "story": "A neighbourhood coffee bar for people who build things.",
       "cta": {"label": "See the menu", "url": "https://example.com"},
       "brand": {"primary": "#C2622D", "accent": "#F6E3C8"}}}'`;

  const curlSteps: { title: string; note?: string; code: string }[] = [
    { title: "Set your key", note: "Create an API key in your dashboard. It is shown once.", code: `export VT=vt_live_YOUR_KEY\nexport BASE=${origin}` },
    { title: "Who am I + next steps", code: `curl -s $BASE/api/v1/me -H "Authorization: Bearer $VT"` },
    { title: "Get the room template (canvas, floor, rules, profile schema, example SVG)", code: `curl -s $BASE/api/v1/template` },
    {
      title: "Create a private draft",
      note: 'Send "svg" (string) or "pngBase64" (transparent 512x512 PNG). Returns the draft with its versionId.',
      code: `curl -s -X POST $BASE/api/v1/drafts \\
  -H "Authorization: Bearer $VT" -H "Content-Type: application/json" \\
  -d '{
    "profile": {
      "name": "Lumen Studio",
      "tagline": "Tiny desk lamps, hand-built in Ghent.",
      "ownerName": "Sam Peeters",
      "category": "Design & craft",
      "country": "Belgium",
      "story": "Started as a weekend project to light a cramped desk.",
      "cta": { "label": "Shop the lamps", "url": "https://example.com" },
      "brand": { "primary": "#72C6BD", "accent": "#F4F1E9" }
    },
    "mainframe": { "x": 196, "y": 214, "w": 150, "h": 150 },
    "svg": "<svg xmlns=\\"http://www.w3.org/2000/svg\\" viewBox=\\"0 0 512 512\\"><polygon points=\\"256,256 512,384 256,512 0,384\\" fill=\\"#1E2834\\" stroke=\\"#F4F1E9\\" stroke-width=\\"2\\"/></svg>"
  }'`,
    },
    { title: "See it (PNG preview on the world canvas, with template checks)", code: `curl -s $BASE/api/v1/drafts/VERSION_ID/preview.png \\\n  -H "Authorization: Bearer $VT" -o preview.png` },
    { title: "Submit for admin review", code: `curl -s -X POST $BASE/api/v1/drafts/VERSION_ID/submit -H "Authorization: Bearer $VT"` },
    { title: "Check the review status", code: `curl -s $BASE/api/v1/drafts/VERSION_ID -H "Authorization: Bearer $VT"` },
  ];

  const tools: [string, string][] = [
    ["get_status", "Who you are, membership, your room + draft statuses, exact next steps."],
    ["import_brand", "Type a website, get a proposed brand kit: name, colours, logo, building, room kit."],
    ["list_room_kits", "Ready-made branded pavilions per industry, with previews."],
    ["create_room_from_kit", "One call: kit + profile + brand colours -> private draft + preview."],
    ["simulate_listing_payment", "The one-time $10 listing fee, simulated. Only after you say yes."],
    ["get_room_brief", "Template, art rules, palette, profile questions and an example room."],
    ["get_world", "Live rooms around Tribe Center and the open slots."],
    ["preview_room", "Renders your room to an image the agent can see, with template checks."],
    ["create_room_draft", "Saves { profile, mainframe, svg } as a private draft."],
    ["list_my_drafts", "Every version of your room and its status."],
    ["submit_for_review", "Sends a draft to the admin queue."],
    ["get_review_status", "Status and admin note for a version."],
    ["set_brand_flag", "Your building's rooftop flag: colour, transparent PNG / SVG logo, short text -> private draft."],
    ["get_brand_flag", "The flag visitors see now, the latest flag draft and the colour swatches."],
  ];

  return (
    <div className="vt-page overflow-x-hidden">
      <SiteHeader />
    <main className="w-full">
      <div className="mx-auto w-full max-w-3xl px-4 pb-24 pt-2 sm:px-6 sm:pt-6">
        <header className="mt-10 sm:mt-14">
          <p className="text-xs font-semibold hp-mono uppercase tracking-[0.12em] text-[#9FD8D1]">For your agent</p>
          <h1 data-split="" className="hp-glow-text mt-3 text-3xl font-semibold leading-tight sm:text-[42px]">Let your agent build your room</h1>
          <p className="mt-4 max-w-2xl text-[15px] leading-relaxed text-[#F4F1E9]/70 sm:text-base">
            Connect Claude Code, Codex or Gemini CLI to Vibe Tribe. Your agent interviews you, draws your room on our isometric template, looks at a rendered preview, and saves it as a{" "}
            <strong className="font-medium text-[#F4F1E9]">private draft</strong>. Nothing goes on the map until you submit and an admin approves it.
          </p>
        </header>

        {/* MCP URL */}
        <section data-reveal="" className="vt-ink hp-glow mt-8 p-4 sm:p-5">
          <div className="text-xs font-medium hp-mono uppercase tracking-[0.12em] text-[#72C6BD]">MCP server URL</div>
          <div className="mt-2 flex items-center gap-3">
            <code className="min-w-0 flex-1 truncate font-mono text-[15px] text-[#F4F1E9] sm:text-base">{mcp}</code>
            <CopyButton value={mcp} />
          </div>
          <p className="mt-2 text-xs leading-relaxed text-[#F4F1E9]/55">Streamable HTTP · OAuth 2.1 account linking (PKCE, dynamic client registration) · or an API key as a Bearer token</p>
        </section>

        <Steps />

        {/* Kits */}
        <section className="mt-14">
          <p className="text-xs font-semibold hp-mono uppercase tracking-[0.12em] text-[#72C6BD]">Fastest path</p>
          <h2 data-split="" className="mt-2 text-xl font-semibold sm:text-2xl">Pick a room kit</h2>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[#F4F1E9]/65">
            Seven ready-made glass pavilions, one per kind of business. Your agent picks the kit, applies your brand colours and logo, and saves a private draft in one call: <Kbd>create_room_from_kit</Kbd> over MCP or <Kbd>{`POST /api/v1/drafts { kit, profile }`}</Kbd>. No drawing needed. Have a website? <Kbd>import_brand</Kbd> (or <Kbd>POST /api/v1/brand-import</Kbd>) reads it and proposes the name, colours, logo, building and kit first; pass its <Kbd>importId</Kbd> along. Members can also do it by hand at{" "}
            <a className="text-[#72C6BD] hover:underline" href="/dashboard/kits">
              /dashboard/kits
            </a>
            .
          </p>
          <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {kits.map((k) => {
              const s = KIT_SAMPLE_NAMES[k.id as KitId];
              return (
                <figure key={k.id} className="overflow-hidden rounded-[3px] border border-[#F4F1E9]/10 bg-[#171D26]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`/api/v1/kits/${k.id}/preview.png?${new URLSearchParams({ name: s.name, category: s.category, size: "320" })}`} alt={`${k.name} kit preview`} width={320} height={320} loading="lazy" className="aspect-square w-full" />
                  <figcaption className="border-t border-[#F4F1E9]/10 px-3 py-2">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-sm font-semibold">{k.name}</span>
                      <code className="font-mono text-[11px] text-[#72C6BD]">{k.id}</code>
                    </div>
                    <div className="mt-0.5 truncate text-[11.5px] text-[#F4F1E9]/50">{k.industries.slice(0, 3).join(" · ")}</div>
                  </figcaption>
                </figure>
              );
            })}
          </div>
          <div className="mt-4">
            <Code code={kitCurl} />
          </div>
        </section>

        {/* Clients */}
        <h2 data-split="" className="mt-14 text-xl font-semibold sm:text-2xl">Connect in one command</h2>
        <p className="mt-2 text-sm text-[#F4F1E9]/60">When the agent first talks to Vibe Tribe it opens a browser tab: sign in, check the agent&apos;s name, press Approve. That links the agent to your account.</p>

        <div className="mt-6 space-y-5">
          <ClientCard name="Claude Code" accent="#9FD8D1">
            <Code code={claude} />
            <Hint>
              Then start <Kbd>claude</Kbd>, run <Kbd>/mcp</Kbd>, pick <b>vibetribe</b> and choose <b>Authenticate</b>. Kick off with the built-in prompt <Kbd>/mcp__vibetribe__build_my_room</Kbd> or just ask:
            </Hint>
            <Code code={prompt} />
          </ClientCard>

          <ClientCard name="OpenAI Codex CLI" accent="#72C6BD">
            <Code code={codexAdd} />
            <Hint>Link your account (opens the browser), then ask Codex to build your room:</Hint>
            <Code code={codexLogin} />
          </ClientCard>

          <ClientCard name="Gemini CLI" accent="#F4F1E9">
            <Code code={geminiAdd} />
            <Hint>
              Or add it to <Kbd>~/.gemini/settings.json</Kbd> (<Kbd>httpUrl</Kbd> = Streamable HTTP):
            </Hint>
            <Code code={geminiJson} />
            <Hint>
              In Gemini CLI run <Kbd>/mcp auth vibetribe</Kbd> to link your account, then ask it to build your room.
            </Hint>
          </ClientCard>
        </div>

        {/* API key alternative */}
        <details className="group mt-8 rounded-[3px] border border-[#F4F1E9]/10 bg-[#171D26] p-4 sm:p-5">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-[15px] font-medium">
            Prefer an API key instead of OAuth?
            <span className="text-[#F4F1E9]/50 transition group-open:rotate-45">+</span>
          </summary>
          <p className="mt-3 text-sm text-[#F4F1E9]/60">
            Create a key in your <a className="text-[#72C6BD] hover:underline" href="/dashboard">dashboard</a> and send it as a Bearer token. Keys start with <Kbd>vt_live_</Kbd>.
          </p>
          <div className="mt-4 space-y-4">
            <Labeled label="Claude Code">
              <Code code={claudeKey} />
            </Labeled>
            <Labeled label="Codex">
              <Code code={codexKey} />
            </Labeled>
            <Labeled label="Gemini CLI · settings.json">
              <Code code={geminiKey} />
            </Labeled>
          </div>
        </details>

        {/* R-2: the walk-in brand space */}
        <h2 data-split="" className="mt-14 text-xl font-semibold sm:text-2xl">Customise the walk-in brand space</h2>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[#F4F1E9]/65">
          Behind the room is a bigger 3D brand space visitors step into. Your agent can furnish it: one of 12 themes, wall / floor / ceiling patterns, 5 lighting presets, signs (lobby, roof, entrance), 62 procedural items on a 16 x 12 grid (desks, sofas, screens, plinths, arcade cabinets, a coffee bar, downloads shelf…), media on screens and posters (image, YouTube video, link, product card, download), particles, music and the door policy (open, doorbell, locked). Saving creates a draft that goes through admin review like every edit. Owners can do the same by hand at <a className="text-[#72C6BD] hover:underline" href="/dashboard/space/room">/dashboard/space/room</a>.
        </p>
        <div className="mt-4 space-y-4">
          <Labeled label="MCP tools">
            <Hint>
              <Kbd>get_brand_space</Kbd> <Kbd>list_room_items</Kbd> <Kbd>apply_room_preset</Kbd> <Kbd>add_room_item</Kbd> <Kbd>update_room_item</Kbd> <Kbd>remove_room_item</Kbd> <Kbd>set_brand_space</Kbd>, then <Kbd>save_space_draft</Kbd> with <Kbd>submit: true</Kbd>. Try: “Make my brand space a cafe template, add a product card on the wall screen and ring-to-enter”.
            </Hint>
          </Labeled>
          <Labeled label="REST · read the spec and the catalog">
            <Code code={roomGet} />
          </Labeled>
          <Labeled label="REST · start from an industry template">
            <Code code={roomTemplate} />
          </Labeled>
          <Labeled label="REST · set the spec and save a draft for review">
            <Code code={roomPut} />
          </Labeled>
        </div>

        {/* Look + brand kit */}
        <h2 data-split="" className="mt-14 text-xl font-semibold sm:text-2xl">The look: your brand, our district</h2>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[#F4F1E9]/65">
          Vibe Tribe is a premium business district. Every plot is the same neutral plinth; your room is a branded glass pavilion or storefront standing on it, and your brand supplies the colour. At night the plinths are dark glass with a thin light edge in your brand colour; by day the district turns into a warm-white architect&apos;s model.
        </p>
        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          <div className="rounded-[3px] border border-[#F4F1E9]/10 bg-[#171D26] p-4">
            <div className="text-xs font-medium hp-mono uppercase tracking-[0.12em] text-[#72C6BD]">Design for</div>
            <ul className="mt-2.5 space-y-1.5 text-sm text-[#F4F1E9]/75">
              <li>Glass facades with thin light frames</li>
              <li>Your name and logo on a fascia sign in your brand colour</li>
              <li>Fittings for your industry: desk, counter, shelving, screens</li>
              <li>Warm interior light, subtle motion (a breathing glow)</li>
            </ul>
          </div>
          <div className="rounded-[3px] border border-[#F4F1E9]/10 bg-[#171D26] p-4">
            <div className="text-xs font-medium hp-mono uppercase tracking-[0.12em] text-[#F4F1E9]/50">Leave out</div>
            <ul className="mt-2.5 space-y-1.5 text-sm text-[#F4F1E9]/60">
              <li>Terrain, rocks, grass or fantasy scenery</li>
              <li>Cartoon or game-style props</li>
              <li>Full-colour backgrounds</li>
              <li>Anything below the floor: the world draws the plinth</li>
            </ul>
          </div>
        </div>
        <div className="mt-3 rounded-[3px] border border-[#F4F1E9]/10 bg-[#171D26] p-4">
          <div className="flex flex-wrap items-center gap-2 text-sm font-medium">
            Brand kit <code className="font-mono text-[12.5px] text-[#72C6BD]">profile.brand</code>
            <span className="ml-auto flex items-center gap-1.5 text-xs text-[#F4F1E9]/50">
              <span className="size-3 rounded-full bg-[#72C6BD]" aria-hidden /> primary
              <span className="ml-2 size-3 rounded-full bg-[#F4F1E9]" aria-hidden /> accent
            </span>
          </div>
          <p className="mt-2 text-sm leading-relaxed text-[#F4F1E9]/60">
            Colours your sign glow, your plinth&apos;s light edge, your profile card and your share cards. Without one, the district uses gold <Kbd>#F2C06B</Kbd>.
          </p>
          <div className="mt-3">
            <Code code={`"brand": {
  "primary": "#72C6BD",
  "accent": "#F4F1E9",
  "logo": "data:image/svg+xml;base64,..."
}`} />
          </div>
        </div>

        {/* F-4: links, files, hours, live build */}
        <h2 data-split="" className="mt-14 text-xl font-semibold sm:text-2xl">Links, downloads, hours · watch it live</h2>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[#F4F1E9]/65">
          Socials (X, LinkedIn, Instagram, YouTube, TikTok, GitHub, Discord…), websites and custom links show on the profile and as link objects in the room. Files (PDF, images, ZIP, Office without macros, text) go on the room&apos;s Downloads shelf: the type is read from the bytes, size limits follow the plan, and files are only ever served as downloads from <code className="font-mono text-[#72C6BD]">/api/downloads/&lt;id&gt;</code>. Everything lands in a private draft that an admin approves. While your agent works, every call appears in <a className="text-[#72C6BD] hover:underline" href="/dashboard/agent-live">Live build</a>; by hand: <a className="text-[#72C6BD] hover:underline" href="/dashboard/links">/dashboard/links</a>.
        </p>
        <div className="mt-4 space-y-4">
          <Labeled label="MCP tools">
            <Hint>
              <Kbd>get_profile_extras</Kbd> <Kbd>set_links</Kbd> <Kbd>add_link</Kbd> <Kbd>reorder_links</Kbd> <Kbd>remove_link</Kbd> <Kbd>upload_file</Kbd> <Kbd>list_files</Kbd> <Kbd>set_downloads</Kbd> <Kbd>set_opening_hours</Kbd>, then <Kbd>save_profile_draft</Kbd>. Also <Kbd>post_update</Kbd> <Kbd>delete_update</Kbd> <Kbd>schedule_launch</Kbd> <Kbd>edit_launch</Kbd> <Kbd>create_poll</Kbd> <Kbd>close_poll</Kbd> <Kbd>moderate_guestbook</Kbd> <Kbd>get_live_build_link</Kbd>.
            </Hint>
          </Labeled>
          <Labeled label="REST · every tool with your key">
            <Hint>
              <Kbd>GET /api/v1/tools</Kbd> lists them with JSON schemas; <Kbd>POST /api/v1/tools/&lt;name&gt;</Kbd> runs one. Shortcuts: <Kbd>POST /api/v1/files</Kbd> (multipart) · <Kbd>PUT /api/v1/links</Kbd> · <Kbd>PUT /api/v1/hours</Kbd> · <Kbd>PUT /api/v1/downloads</Kbd> · <Kbd>POST /api/v1/profile/save</Kbd>.
            </Hint>
          </Labeled>
        </div>

        {/* Tools */}
        <h2 data-split="" className="mt-14 text-xl font-semibold sm:text-2xl">What your agent can do</h2>
        <div className="mt-5 overflow-hidden rounded-[3px] border border-[#F4F1E9]/10">
          {tools.map(([name, what], i) => (
            <div key={name} className={`flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-baseline sm:gap-5 ${i % 2 ? "bg-[#171D26]" : "bg-[#121821]"}`}>
              <code className="shrink-0 font-mono text-[13px] text-[#72C6BD] sm:w-56">{name}</code>
              <span className="text-sm text-[#F4F1E9]/70">{what}</span>
            </div>
          ))}
        </div>
        <p className="mt-3 text-sm text-[#F4F1E9]/55">
          Plus the <Kbd>build_my_room</Kbd> prompt that walks the agent through interview → design → preview → fix → draft → submit.
        </p>

        {/* REST */}
        <h2 data-split="" className="mt-14 text-xl font-semibold sm:text-2xl">REST API with curl</h2>
        <p className="mt-2 text-sm text-[#F4F1E9]/60">
          Same flow without MCP. Every route takes <Kbd>Authorization: Bearer vt_live_…</Kbd> (or an OAuth access token) and answers JSON; errors look like <Kbd>{`{"error": "..."}`}</Kbd>.
        </p>
        <ol className="mt-6 space-y-6">
          {curlSteps.map((s, i) => (
            <li key={s.title} className="grid grid-cols-[28px_minmax(0,1fr)] gap-3">
              <span className="grid size-7 place-items-center rounded-full border border-[#F4F1E9]/20 font-mono text-xs text-[#9FD8D1]">{i + 1}</span>
              <div className="min-w-0">
                <div className="text-[15px] font-medium">{s.title}</div>
                {s.note ? <p className="mt-1 text-sm text-[#F4F1E9]/55">{s.note}</p> : null}
                <div className="mt-2">
                  <Code code={s.code} />
                </div>
              </div>
            </li>
          ))}
        </ol>
        <div className="mt-6 rounded-[3px] border border-[#F4F1E9]/10 bg-[#171D26] p-4 font-mono text-[12.5px] leading-6 text-[#F4F1E9]/70">
          <div>GET  /api/v1/me</div>
          <div>GET  /api/v1/template</div>
          <div>GET  /api/v1/kits · GET /api/v1/kits/:id/preview.png</div>
          <div>POST /api/v1/brand-import  ({"{ url }"} → proposed brand kit + importId)</div>
          <div>GET  /api/v1/drafts · POST /api/v1/drafts  ({"{ profile, mainframe, svg | pngBase64 }"} or {"{ kit, profile }"})</div>
          <div>GET  /api/v1/drafts/:id</div>
          <div>POST /api/v1/drafts/:id/submit</div>
          <div>GET  /api/v1/drafts/:id/preview.png</div>
          <div>POST /api/v1/preview  (dry-run render of {"{ svg, mainframe }"})</div>
          <div>GET  /api/flags · POST /api/flags  ({"{ flag: { color, logo?, text?, backing? }, submit? }"} → rooftop flag draft)</div>
        </div>

        {/* PDF */}
        <section className="mt-14 flex flex-col gap-4 rounded-[3px] border border-[#9FD8D1]/30 bg-[#9FD8D1]/[0.06] p-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-semibold">The room brief, as a PDF</h2>
            <p className="mt-1 text-sm text-[#F4F1E9]/65">Template, art rules and profile questions on paper. Hand it to any agent or designer, then upload a transparent PNG.</p>
          </div>
          <a href="/api/brief" className="inline-flex h-11 shrink-0 items-center justify-center rounded-[3px] bg-gradient-to-b from-[#72c6bd] to-[#4f9e96] px-5 text-sm font-semibold text-[#10151D] transition hover:bg-[#f6cf8a]">
            Download PDF brief
          </a>
        </section>

        <section className="mt-14">
          <h2 data-split="" className="text-xl font-semibold sm:text-2xl">Good to know</h2>
          <ul className="mt-4 space-y-3 text-sm leading-relaxed text-[#F4F1E9]/70">
            <Li>Building unlocks after the simulated one-time $10 listing fee (no real money) and your first real agent connection. Your agent can ask you and pay it with <Kbd>simulate_listing_payment</Kbd>.</Li>
            <Li>Rooms are 512×512 SVG (or transparent PNG) on a 2:1 isometric floor diamond. The world adds the plinth under it and places your room next to Tribe Center.</Li>
            <Li>Every route creates a private draft. You submit it; an admin approves it onto the map or sends it back with a note.</Li>
            <Li>OAuth discovery: <Kbd>/.well-known/oauth-protected-resource</Kbd> and <Kbd>/.well-known/oauth-authorization-server</Kbd>. Loopback redirect URIs accept any port.</Li>
          </ul>
        </section>
      </div>
    </main>
    </div>
  );
}

function Steps() {
  const steps = [
    ["Connect", "Add the MCP URL to your agent."],
    ["Link", "Sign in and approve in the browser."],
    ["Build", "Your agent interviews you and draws the room."],
    ["Submit", "Preview, submit, an admin places it."],
  ];
  return (
    <ol className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-4">
      {steps.map(([t, d], i) => (
        <li key={t} className="rounded-[3px] border border-[#F4F1E9]/10 bg-[#171D26] p-3.5">
          <div className="font-mono text-xs text-[#9FD8D1]">0{i + 1}</div>
          <div className="mt-1 text-sm font-semibold">{t}</div>
          <div className="mt-1 text-xs leading-relaxed text-[#F4F1E9]/55">{d}</div>
        </li>
      ))}
    </ol>
  );
}

function ClientCard({ name, accent, children }: { name: string; accent: string; children: React.ReactNode }) {
  return (
    <section className="rounded-[3px] border border-[#F4F1E9]/10 bg-[#171D26] p-4 sm:p-5">
      <h3 className="flex items-center gap-2.5 text-base font-semibold">
        <span className="size-2.5 rounded-full" style={{ background: accent }} aria-hidden />
        {name}
      </h3>
      <div className="mt-3 space-y-3">{children}</div>
    </section>
  );
}

function Code({ code }: { code: string }) {
  return (
    <div className="relative min-w-0 rounded-[3px] border border-[#F4F1E9]/10 bg-[#0C1017]">
      <div className="absolute right-2 top-2">
        <CopyButton value={code} />
      </div>
      <pre className="overflow-x-auto px-3.5 py-3 pr-20 font-mono text-[12.5px] leading-relaxed text-[#F4F1E9]/90">
        <code>{code}</code>
      </pre>
    </div>
  );
}

function Hint({ children }: { children: React.ReactNode }) {
  return <p className="text-sm leading-relaxed text-[#F4F1E9]/60">{children}</p>;
}

function Kbd({ children }: { children: React.ReactNode }) {
  return <code className="rounded-md border border-[#F4F1E9]/10 bg-[#0C1017] px-1.5 py-0.5 font-mono text-[12px] text-[#F4F1E9]/85">{children}</code>;
}

function Labeled({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="mb-1.5 text-xs font-medium hp-mono uppercase tracking-[0.12em] text-[#F4F1E9]/45">{label}</div>
      {children}
    </div>
  );
}

function Li({ children }: { children: React.ReactNode }) {
  return (
    <li className="flex gap-3">
      <span className="mt-2 size-1.5 shrink-0 rotate-45 bg-[#72C6BD]" aria-hidden />
      <span>{children}</span>
    </li>
  );
}
