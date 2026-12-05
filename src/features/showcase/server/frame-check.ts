import "server-only";
import http from "node:http";
import https from "node:https";
import net from "node:net";
import { checkUrl, FetchBlocked, MAX_REDIRECTS, resolvePublic, USER_AGENT, type Resolved } from "@/lib/brand-import/net";

/**
 * "Can this demo be framed inside the room?"
 *
 * Lane A's safeFetch (src/lib/brand-import/net.ts) returns the body but not the response headers,
 * and embeddability lives entirely in headers (X-Frame-Options, CSP frame-ancestors). So this
 * module builds a HEADERS-ONLY request out of Lane A's SSRF primitives — never its own checks:
 *  - every hop: checkUrl() (http/https, ports 80/443, no credentials, no private hostnames)
 *  - every hop: resolvePublic() (all resolved IPs must be public) and the socket is PINNED to the
 *    validated address (no DNS-rebinding window), max 3 redirects, 5 s deadline per hop
 *  - the body is never read: the socket is destroyed as soon as headers arrive.
 * If Lane A ever exposes headers on SafeResponse, this can become a 10-line wrapper.
 */

export type FrameVerdict = { embeddable: boolean; reason: string; finalUrl: string };

const TIMEOUT_MS = 5000;

function headersOnce(u: URL, pinned: Resolved): Promise<{ status: number; headers: http.IncomingHttpHeaders }> {
  return new Promise((resolve, reject) => {
    const mod = u.protocol === "https:" ? https : http;
    const timer = setTimeout(() => req.destroy(new FetchBlocked("timeout", "The site took longer than 5 seconds to answer.")), TIMEOUT_MS);
    const req = mod.request(
      {
        protocol: u.protocol,
        hostname: u.hostname.replace(/^\[|\]$/g, ""),
        port: u.port || (u.protocol === "https:" ? 443 : 80),
        path: `${u.pathname}${u.search}`,
        method: "GET",
        headers: { "User-Agent": USER_AGENT, Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5", "Accept-Language": "en" },
        lookup: (_host, options, cb) => {
          const opts = typeof options === "object" ? options : {};
          if ((opts as { all?: boolean }).all) (cb as unknown as (e: null, a: { address: string; family: number }[]) => void)(null, [{ address: pinned.address, family: pinned.family }]);
          else cb(null, pinned.address, pinned.family);
        },
        servername: net.isIP(u.hostname) ? undefined : u.hostname,
        agent: false,
        timeout: TIMEOUT_MS,
      },
      (res) => {
        clearTimeout(timer);
        const out = { status: res.statusCode ?? 0, headers: res.headers };
        res.destroy(); // never read the body
        resolve(out);
      },
    );
    req.on("timeout", () => req.destroy(new FetchBlocked("timeout", "The site took longer than 5 seconds to answer.")));
    req.on("error", (e) => {
      clearTimeout(timer);
      reject(e instanceof FetchBlocked ? e : new FetchBlocked("network", `Couldn't reach the site (${(e as NodeJS.ErrnoException).code ?? e.message}).`));
    });
    req.end();
  });
}

/** Parse the frame-ancestors directive (if any) out of one or more CSP headers. */
export function frameAncestors(csp: string | string[] | undefined): string[] | null {
  if (!csp) return null;
  const all = (Array.isArray(csp) ? csp : [csp]).join(",");
  for (const policy of all.split(",")) {
    for (const d of policy.split(";")) {
      const parts = d.trim().split(/\s+/);
      if (parts[0]?.toLowerCase() === "frame-ancestors") return parts.slice(1).map((x) => x.toLowerCase());
    }
  }
  return null;
}

/** Would a page with these headers render inside an iframe on `ourOrigin`? */
export function verdictFromHeaders(headers: http.IncomingHttpHeaders, ourOrigin: string): { embeddable: boolean; reason: string } {
  const fa = frameAncestors(headers["content-security-policy"]);
  if (fa) {
    // CSP frame-ancestors wins over X-Frame-Options in every modern browser.
    if (fa.includes("'none'")) return { embeddable: false, reason: "The site forbids framing (CSP frame-ancestors 'none')." };
    const ours = new URL(ourOrigin);
    const ok = fa.some((src) => {
      if (src === "*") return true;
      if (src === "https:" && ours.protocol === "https:") return true;
      if (src === "'self'") return false;
      const s = src.replace(/\/$/, "");
      if (s === ours.origin || s === ours.host) return true;
      const wild = /^(https?:\/\/)?\*\.(.+)$/.exec(s);
      return !!wild && ours.host.endsWith(`.${wild[2]}`);
    });
    return ok ? { embeddable: true, reason: "The site allows framing (CSP frame-ancestors)." } : { embeddable: false, reason: "The site only allows framing on its own domains (CSP frame-ancestors)." };
  }
  const xfo = String(headers["x-frame-options"] ?? "").toLowerCase().trim();
  if (xfo === "deny") return { embeddable: false, reason: "The site forbids framing (X-Frame-Options: DENY)." };
  if (xfo === "sameorigin") return { embeddable: false, reason: "The site only allows framing on its own domain (X-Frame-Options: SAMEORIGIN)." };
  if (xfo.startsWith("allow-from")) return { embeddable: false, reason: "The site restricts framing (X-Frame-Options: ALLOW-FROM)." };
  return { embeddable: true, reason: "No framing restrictions." };
}

/**
 * Check a demo URL. Blocked/unsafe URLs, HTTP-only pages (mixed content on our HTTPS site),
 * pages on our own origin (sandbox escape with allow-scripts + allow-same-origin) and errors
 * are all "not embeddable": the visitor gets a preview card + "Open demo" instead.
 */
export async function checkEmbeddable(input: string, ourOrigin: string): Promise<FrameVerdict> {
  let u: URL;
  try {
    u = new URL(input);
  } catch {
    return { embeddable: false, reason: "Not a valid link.", finalUrl: input };
  }
  const ours = (() => {
    try {
      return new URL(ourOrigin);
    } catch {
      return null;
    }
  })();
  try {
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      checkUrl(u);
      if (ours && u.host === ours.host) return { embeddable: false, reason: "Links to Vibe Tribe itself open in a new tab.", finalUrl: u.toString() };
      const pinned = await resolvePublic(u.hostname);
      const r = await headersOnce(u, pinned);
      if (r.status >= 300 && r.status < 400) {
        const loc = r.headers.location;
        if (!loc) return { embeddable: false, reason: `Redirect without a location (HTTP ${r.status}).`, finalUrl: u.toString() };
        if (hop === MAX_REDIRECTS) return { embeddable: false, reason: "The site redirects too many times.", finalUrl: u.toString() };
        u = new URL(Array.isArray(loc) ? loc[0] : loc, u);
        continue;
      }
      if (r.status >= 400) return { embeddable: false, reason: `The site answered HTTP ${r.status}.`, finalUrl: u.toString() };
      if (u.protocol === "http:" && ours?.protocol === "https:") return { embeddable: false, reason: "The demo is served over plain HTTP, which browsers block inside a secure page.", finalUrl: u.toString() };
      return { ...verdictFromHeaders(r.headers, ourOrigin), finalUrl: u.toString() };
    }
  } catch (e) {
    return { embeddable: false, reason: e instanceof FetchBlocked ? e.message : "Couldn't check the site.", finalUrl: u.toString() };
  }
  return { embeddable: false, reason: "The site redirects too many times.", finalUrl: u.toString() };
}
