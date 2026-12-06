import "server-only";
import { z } from "zod";
import type { User } from "@/db/schema";
import { errorResponse, HttpError, requireUser } from "@/lib/auth";
import { getOrigin } from "@/lib/oauth";
import { MCP_TOOL_EXTENSIONS } from "@/extensions/mcp-registry";
import { limit } from "@/lib/rate-limit";
import { filePlanLimits } from "../shared";
import { fileLimitsFor, uploadFile } from "./files";
import { recordStep } from "./steps";

/** Read an upload: multipart `file` (+ title, description) or JSON { filename, contentBase64, title?, description? }. */
export async function readUpload(req: Request, user: User): Promise<{ bytes: Buffer; filename: string; title?: string; description?: string }> {
  const lim = await fileLimitsFor(user).catch(() => filePlanLimits("flagship"));
  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > lim.maxBytes * 1.4 + 64 * 1024) throw new HttpError(413, `Files on the ${lim.label} plan can be up to ${lim.maxBytes / 1048576} MB.`);
  const ct = req.headers.get("content-type") ?? "";
  if (ct.startsWith("multipart/form-data")) {
    const form = await req.formData();
    const file = form.get("file");
    if (!file || typeof file === "string") throw new HttpError(400, "Form field `file` is required.");
    if (file.size > lim.maxBytes) throw new HttpError(413, `Files on the ${lim.label} plan can be up to ${lim.maxBytes / 1048576} MB.`);
    const str = (k: string) => (typeof form.get(k) === "string" ? (form.get(k) as string) : undefined);
    return { bytes: Buffer.from(await file.arrayBuffer()), filename: file.name || "download", title: str("title"), description: str("description") };
  }
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const b64 = typeof body?.contentBase64 === "string" ? body.contentBase64 : typeof body?.base64 === "string" ? body.base64 : null;
  if (!body || !b64) throw new HttpError(400, 'Send multipart/form-data with `file`, or JSON {"filename": "menu.pdf", "contentBase64": "...", "title": "Menu"}.');
  const bytes = Buffer.from(b64.replace(/^data:[^,]*,/, "").replace(/\s+/g, ""), "base64");
  if (!bytes.length) throw new HttpError(400, "contentBase64 is empty or not base64.");
  return { bytes, filename: String(body.filename ?? "download"), title: typeof body.title === "string" ? body.title : undefined, description: typeof body.description === "string" ? body.description : undefined };
}

export async function handleUpload(req: Request, user: User, origin: string) {
  const up = await readUpload(req, user);
  return uploadFile(user, up, origin);
}

/** Session-cookie routes for the dashboard (CSRF is guarded by src/proxy.ts). */
export async function withSession(req: Request, fn: (user: User, origin: string) => Promise<Response>): Promise<Response> {
  try {
    const user = await requireUser();
    const res = await fn(user, getOrigin(req));
    res.headers.set("Cache-Control", "private, no-store");
    return res;
  } catch (e) {
    return errorResponse(e);
  }
}

/* ------------------------- REST parity for every MCP extension tool ------------------------- */

export function toolCatalog(origin: string) {
  return MCP_TOOL_EXTENSIONS.map((t) => {
    let schema: unknown = null;
    try {
      schema = z.toJSONSchema(z.object(t.inputShape as z.ZodRawShape), { io: "input", unrepresentable: "any" });
    } catch {
      schema = null;
    }
    return { name: t.name, description: t.description, endpoint: `${origin}/api/v1/tools/${t.name}`, inputSchema: schema };
  });
}

/** Run one extension tool for the Bearer user: same validation as MCP, rate-limited, logged to the live build. */
export async function runTool(user: User, origin: string, name: string, args: unknown): Promise<unknown> {
  const t = MCP_TOOL_EXTENSIONS.find((x) => x.name === name);
  if (!t) throw new HttpError(404, `Unknown tool "${name}". GET /api/v1/tools lists them.`);
  limit(`v1tools:${user.id}`, 120, 60_000, "Too many tool calls (120 per minute). Slow down a little.");
  const parsed = z.object(t.inputShape as z.ZodRawShape).parse(args ?? {});
  try {
    const out = await t.handler({ user, origin }, parsed);
    await recordStep(user.id, "api", name, parsed, out && typeof out === "object" ? (out as Record<string, unknown>) : null, true);
    return out;
  } catch (e) {
    await recordStep(user.id, "api", name, parsed, null, false);
    // feature lanes throw plain Errors with user-facing text ("Your room isn't live yet"); keep DB internals out
    if (e instanceof Error && !(e instanceof HttpError) && !("issues" in e) && e.message.length < 240 && !/sql|relation|column|constraint|ECONN|syntax/i.test(e.message)) throw new HttpError(400, e.message);
    throw e;
  }
}
