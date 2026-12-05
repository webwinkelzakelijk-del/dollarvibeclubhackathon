import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { createMcpServer } from "@/lib/mcp/server";
import { bearerUser, hasBearer, unauthorized } from "@/lib/mcp/http";
import { CORS_HEADERS, getOrigin } from "@/lib/oauth";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Remote MCP server (Streamable HTTP, stateless). Works with Claude Code, Codex, Gemini CLI,
 * Cursor, the MCP Inspector, ...
 *
 *   claude mcp add --transport http vibetribe https://<host>/api/mcp
 *
 * Auth: OAuth 2.1 access token (linked account) or an API key (vt_live_...). Without one we
 * answer 401 + WWW-Authenticate pointing at our protected-resource metadata, which makes
 * the client start the OAuth "link your account" flow automatically.
 *
 * Stateless: every POST gets a fresh server + transport, so any instance can serve any request
 * (scale-to-zero, several replicas). No server-initiated stream: GET/DELETE answer 405.
 */
function withCors(res: Response): Response {
  const headers = new Headers(res.headers);
  for (const [k, v] of Object.entries(CORS_HEADERS)) headers.set(k, v);
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}

function rpcError(status: number, code: number, message: string): Response {
  return withCors(Response.json({ jsonrpc: "2.0", error: { code, message }, id: null }, { status }));
}

export async function POST(req: Request) {
  const user = await bearerUser(req);
  if (!user) return unauthorized(req, hasBearer(req));

  const raw = await req.text();
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return rpcError(400, -32700, "Parse error: body must be JSON-RPC 2.0");
  }

  // Be forgiving about headers: some clients omit one of the two required Accept types
  // or the JSON content type. We always answer with plain JSON (no SSE needed).
  const headers = new Headers(req.headers);
  const accept = headers.get("accept") ?? "";
  if (!accept.includes("application/json") || !accept.includes("text/event-stream")) headers.set("accept", "application/json, text/event-stream");
  headers.set("content-type", "application/json");
  const fwd = new Request(req.url, { method: "POST", headers, body: raw });

  const origin = getOrigin(req);
  const server = createMcpServer(user, origin);
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  try {
    await server.connect(transport);
    const token = /^Bearer\s+(.+)$/i.exec(req.headers.get("authorization") ?? "")?.[1]?.trim() ?? "";
    const res = await transport.handleRequest(fwd, {
      parsedBody: parsed,
      authInfo: { token, clientId: user.id, scopes: ["rooms"], extra: { userId: user.id } },
    });
    return withCors(res);
  } catch (e) {
    console.error("[mcp] request failed", e);
    return rpcError(500, -32603, "Internal server error");
  } finally {
    // JSON response mode: the body is fully built, so tearing down is safe.
    void transport.close().catch(() => {});
    void server.close().catch(() => {});
  }
}

async function notAllowed(req: Request) {
  const user = await bearerUser(req);
  if (!user) return unauthorized(req, hasBearer(req));
  return withCors(
    Response.json(
      { jsonrpc: "2.0", error: { code: -32000, message: "Method not allowed: this MCP server is stateless; use POST." }, id: null },
      { status: 405, headers: { Allow: "POST, OPTIONS" } },
    ),
  );
}

export const GET = notAllowed;
export const DELETE = notAllowed;

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}
