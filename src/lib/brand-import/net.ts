/**
 * SSRF-hardened HTTP client for Brand Import ("type your website, get your building").
 *
 * Every request, and every redirect hop:
 *  - http/https only, default ports only (80/443), no credentials in the URL
 *  - the hostname is resolved once; if ANY address is private / loopback / link-local /
 *    CGNAT / multicast / reserved / cloud-metadata (IPv4 or IPv6, incl. IPv4-mapped,
 *    NAT64 and 6to4 forms) the request is refused
 *  - the TCP connection is pinned to the validated address (no DNS-rebinding window)
 *  - max 3 redirects, 5 s timeout, 2 MB cap on the decompressed body, content-type checks
 *  - no cookies sent, Set-Cookie ignored, fixed User-Agent
 */
import dns from "node:dns";
import http from "node:http";
import https from "node:https";
import net from "node:net";
import zlib from "node:zlib";

export const USER_AGENT = "VibeTribeBrandImport/1.0 (+https://vibetribe.apps.breezedeploy.dev/docs/agents)";
export const MAX_REDIRECTS = 3;
export const TIMEOUT_MS = 5000;
export const MAX_BYTES = 2 * 1024 * 1024;

export class FetchBlocked extends Error {
  constructor(
    public code: "bad_url" | "blocked_address" | "dns_failed" | "too_many_redirects" | "timeout" | "too_large" | "bad_content_type" | "http_error" | "network",
    message: string,
  ) {
    super(message);
  }
}

/* ------------------------------- IP blocking -------------------------------- */

function v4ToInt(ip: string): number {
  return ip.split(".").reduce((acc, o) => (acc << 8) + Number(o), 0) >>> 0;
}

const V4_BLOCKED: [string, number][] = [
  ["0.0.0.0", 8], // "this" network
  ["10.0.0.0", 8], // private
  ["100.64.0.0", 10], // CGNAT
  ["127.0.0.0", 8], // loopback
  ["169.254.0.0", 16], // link-local + cloud metadata (169.254.169.254)
  ["172.16.0.0", 12], // private
  ["192.0.0.0", 24], // IETF protocol assignments (incl. 192.0.0.192 Oracle metadata)
  ["192.0.2.0", 24], // TEST-NET-1
  ["192.88.99.0", 24], // 6to4 relay anycast
  ["192.168.0.0", 16], // private
  ["198.18.0.0", 15], // benchmarking
  ["198.51.100.0", 24], // TEST-NET-2
  ["203.0.113.0", 24], // TEST-NET-3
  ["224.0.0.0", 4], // multicast
  ["240.0.0.0", 4], // reserved + broadcast
];
const V4_RANGES = V4_BLOCKED.map(([base, bits]) => {
  const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
  // >>> 0 keeps both sides unsigned: JS bitwise ops are signed 32-bit, which would break every range >= 128.0.0.0.
  return { net: (v4ToInt(base) & mask) >>> 0, mask };
});

export function isBlockedIPv4(ip: string): boolean {
  if (net.isIPv4(ip) === false) return true;
  const n = v4ToInt(ip);
  return V4_RANGES.some((r) => ((n & r.mask) >>> 0) === r.net);
}

/** Expand an IPv6 address (incl. "::" and an embedded dotted quad) into 8 16-bit groups. */
export function expandIPv6(ip: string): number[] | null {
  let s = ip.split("%")[0].toLowerCase();
  if (s.startsWith("[") && s.endsWith("]")) s = s.slice(1, -1);
  let tail: number[] = [];
  const v4 = /(\d{1,3}(?:\.\d{1,3}){3})$/.exec(s);
  if (v4) {
    if (!net.isIPv4(v4[1])) return null;
    const n = v4ToInt(v4[1]);
    tail = [(n >>> 16) & 0xffff, n & 0xffff];
    s = s.slice(0, -v4[1].length);
    if (s.endsWith(":") && !s.endsWith("::")) s = s.slice(0, -1);
  }
  const parts = s.split("::");
  if (parts.length > 2) return null;
  const head = parts[0] ? parts[0].split(":") : [];
  const rest = parts.length === 2 && parts[1] ? parts[1].split(":") : [];
  const parse = (g: string[]) => g.map((x) => (/^[0-9a-f]{1,4}$/.test(x) ? parseInt(x, 16) : NaN));
  const h = parse(head);
  const r = parse(rest);
  if ([...h, ...r].some(Number.isNaN)) return null;
  const total = h.length + r.length + tail.length;
  if (parts.length === 1 && total !== 8) return null;
  if (total > 8) return null;
  const zeros = new Array(8 - total).fill(0);
  return parts.length === 2 ? [...h, ...zeros, ...r, ...tail] : [...h, ...r, ...tail];
}

export function isBlockedIPv6(ip: string): boolean {
  const g = expandIPv6(ip);
  if (!g) return true;
  const all0 = (from: number, to: number) => g.slice(from, to).every((x) => x === 0);
  const embeddedV4 = (hi: number, lo: number) => `${g[hi] >> 8}.${g[hi] & 255}.${g[lo] >> 8}.${g[lo] & 255}`;
  if (all0(0, 8)) return true; // :: unspecified
  if (all0(0, 7) && g[7] === 1) return true; // ::1 loopback
  if (all0(0, 5) && g[5] === 0xffff) return isBlockedIPv4(embeddedV4(6, 7)); // ::ffff:a.b.c.d IPv4-mapped
  if (all0(0, 6)) return true; // ::a.b.c.d IPv4-compatible (deprecated)
  if (all0(0, 4) && g[4] === 0xffff && g[5] === 0) return true; // ::ffff:0:a.b.c.d IPv4-translated
  if (g[0] === 0x64 && g[1] === 0xff9b && all0(2, 6)) return isBlockedIPv4(embeddedV4(6, 7)); // 64:ff9b::/96 NAT64
  if (g[0] === 0x64 && g[1] === 0xff9b && g[2] === 1) return true; // 64:ff9b:1::/48 local-use NAT64
  if (g[0] === 0x2002) return isBlockedIPv4(embeddedV4(1, 2)); // 6to4 embeds an IPv4
  if (g[0] === 0x2001 && g[1] === 0) return true; // Teredo 2001::/32
  if (g[0] === 0x2001 && g[1] === 0xdb8) return true; // documentation
  if (g[0] === 0x0100 && all0(1, 4)) return true; // discard-only 100::/64
  if ((g[0] & 0xfe00) === 0xfc00) return true; // unique local fc00::/7 (incl. AWS fd00:ec2::254)
  if ((g[0] & 0xffc0) === 0xfe80) return true; // link-local fe80::/10
  if ((g[0] & 0xffc0) === 0xfec0) return true; // site-local fec0::/10
  if ((g[0] & 0xff00) === 0xff00) return true; // multicast
  return false;
}

/** True if this address must never be fetched. Unknown formats are blocked. */
export function isBlockedIp(ip: string): boolean {
  const kind = net.isIP(ip.replace(/^\[|\]$/g, "").split("%")[0]);
  if (kind === 4) return isBlockedIPv4(ip);
  if (kind === 6) return isBlockedIPv6(ip);
  return true;
}

/* ------------------------------- URL checks --------------------------------- */

const BLOCKED_HOSTNAMES = /(^|\.)(localhost|local|internal|intranet|lan|home|corp|localdomain|metadata\.google\.internal)$/i;

export function normalizeInputUrl(input: string): URL {
  let s = String(input ?? "").trim();
  if (!s) throw new FetchBlocked("bad_url", "Enter your website address, e.g. example.com");
  if (s.length > 2000) throw new FetchBlocked("bad_url", "That address is too long.");
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) s = `https://${s}`;
  let u: URL;
  try {
    u = new URL(s);
  } catch {
    throw new FetchBlocked("bad_url", "That doesn't look like a website address.");
  }
  checkUrl(u);
  return u;
}

export function checkUrl(u: URL): void {
  if (u.protocol !== "http:" && u.protocol !== "https:") throw new FetchBlocked("bad_url", "Only http and https websites can be imported.");
  if (u.username || u.password) throw new FetchBlocked("bad_url", "Addresses with credentials are not allowed.");
  if (u.port && !["80", "443"].includes(u.port)) throw new FetchBlocked("bad_url", "Only standard web ports (80/443) are allowed.");
  const host = u.hostname.replace(/^\[|\]$/g, "");
  if (!host || (!net.isIP(host) && !host.includes("."))) throw new FetchBlocked("bad_url", "Use a public domain name, e.g. example.com");
  if (BLOCKED_HOSTNAMES.test(host)) throw new FetchBlocked("blocked_address", "That address points to a private network.");
  if (net.isIP(host) && isBlockedIp(host)) throw new FetchBlocked("blocked_address", "That address points to a private network.");
}

export type Resolved = { address: string; family: 4 | 6 };

/** Resolve and validate: every returned address must be public. */
export async function resolvePublic(hostname: string, lookup = dns.promises.lookup): Promise<Resolved> {
  const host = hostname.replace(/^\[|\]$/g, "");
  if (net.isIP(host)) {
    if (isBlockedIp(host)) throw new FetchBlocked("blocked_address", "That address points to a private network.");
    return { address: host, family: net.isIP(host) as 4 | 6 };
  }
  let addrs: { address: string; family: number }[];
  try {
    addrs = await lookup(host, { all: true, verbatim: true });
  } catch {
    throw new FetchBlocked("dns_failed", `Couldn't find ${host}. Check the address.`);
  }
  if (!addrs.length) throw new FetchBlocked("dns_failed", `Couldn't find ${host}.`);
  if (addrs.some((a) => isBlockedIp(a.address))) throw new FetchBlocked("blocked_address", "That address points to a private network.");
  const pick = addrs.find((a) => a.family === 4) ?? addrs[0];
  return { address: pick.address, family: pick.family as 4 | 6 };
}

/* --------------------------------- fetch ------------------------------------ */

export type SafeResponse = { url: string; status: number; contentType: string; body: Buffer; truncated: boolean };

type Opts = {
  /** Accepted content-type prefixes, e.g. ["text/html"]. */
  accept: string[];
  maxBytes?: number;
  /** For HTML we keep the first maxBytes and parse what we have instead of failing. */
  allowTruncate?: boolean;
  acceptHeader?: string;
};

function requestOnce(u: URL, pinned: Resolved, o: Opts, deadline: number): Promise<{ status: number; headers: http.IncomingHttpHeaders; body: Buffer; truncated: boolean }> {
  return new Promise((resolveP, rejectP) => {
    const mod = u.protocol === "https:" ? https : http;
    const remaining = Math.max(1, deadline - Date.now());
    // Hard deadline for the whole exchange (connect + headers + body), not just socket idle time.
    const timer = setTimeout(() => req.destroy(new FetchBlocked("timeout", "The website took longer than 5 seconds to answer.")), remaining);
    const resolve = (v: { status: number; headers: http.IncomingHttpHeaders; body: Buffer; truncated: boolean }) => {
      clearTimeout(timer);
      resolveP(v);
    };
    const reject = (e: unknown) => {
      clearTimeout(timer);
      rejectP(e);
    };
    const req = mod.request(
      {
        protocol: u.protocol,
        hostname: u.hostname.replace(/^\[|\]$/g, ""),
        port: u.port || (u.protocol === "https:" ? 443 : 80),
        path: `${u.pathname}${u.search}`,
        method: "GET",
        headers: {
          "User-Agent": USER_AGENT,
          Accept: o.acceptHeader ?? "*/*",
          "Accept-Encoding": "gzip, deflate, br",
          "Accept-Language": "en",
        },
        // Pin the socket to the address we validated (no second DNS lookup = no rebinding).
        lookup: (_host, options, cb) => {
          const opts = typeof options === "object" ? options : {};
          if ((opts as { all?: boolean }).all) (cb as unknown as (e: null, a: { address: string; family: number }[]) => void)(null, [{ address: pinned.address, family: pinned.family }]);
          else cb(null, pinned.address, pinned.family);
        },
        servername: net.isIP(u.hostname) ? undefined : u.hostname,
        agent: false,
        timeout: remaining,
      },
      (res) => {
        const status = res.statusCode ?? 0;
        if (status >= 300 && status < 400) {
          res.resume();
          return resolve({ status, headers: res.headers, body: Buffer.alloc(0), truncated: false });
        }
        const max = o.maxBytes ?? MAX_BYTES;
        const declared = Number(res.headers["content-length"] ?? 0);
        if (declared > max && !o.allowTruncate) {
          res.destroy();
          return reject(new FetchBlocked("too_large", "The response is larger than 2 MB."));
        }
        const enc = String(res.headers["content-encoding"] ?? "").toLowerCase();
        let stream: NodeJS.ReadableStream = res;
        if (enc === "gzip" || enc === "x-gzip") stream = res.pipe(zlib.createGunzip());
        else if (enc === "deflate") stream = res.pipe(zlib.createInflate());
        else if (enc === "br") stream = res.pipe(zlib.createBrotliDecompress());
        const chunks: Buffer[] = [];
        let size = 0;
        let done = false;
        const finish = (truncated: boolean) => {
          if (done) return;
          done = true;
          resolve({ status, headers: res.headers, body: Buffer.concat(chunks), truncated });
        };
        stream.on("data", (c: Buffer) => {
          if (done) return;
          size += c.length;
          if (size > max) {
            if (o.allowTruncate) {
              chunks.push(c.subarray(0, c.length - (size - max)));
              finish(true);
              res.destroy();
            } else {
              done = true;
              res.destroy();
              reject(new FetchBlocked("too_large", "The response is larger than 2 MB."));
            }
            return;
          }
          chunks.push(c);
        });
        stream.on("end", () => finish(false));
        stream.on("error", (e) => {
          if (!done) {
            done = true;
            reject(new FetchBlocked("network", `Couldn't read the response (${(e as Error).message}).`));
          }
        });
      },
    );
    req.on("timeout", () => req.destroy(new FetchBlocked("timeout", "The website took longer than 5 seconds to answer.")));
    req.on("error", (e) => reject(e instanceof FetchBlocked ? e : new FetchBlocked("network", `Couldn't reach the website (${(e as NodeJS.ErrnoException).code ?? e.message}).`)));
    req.end();
  });
}

/**
 * GET a public URL safely. Follows at most 3 redirects, re-validating protocol, port,
 * hostname and resolved IPs on every hop. 5 s timeout per request.
 */
export async function safeFetch(input: string | URL, o: Opts, resolver?: typeof dns.promises.lookup): Promise<SafeResponse> {
  let u = typeof input === "string" ? normalizeInputUrl(input) : input;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    checkUrl(u);
    const pinned = await resolvePublic(u.hostname, resolver);
    const deadline = Date.now() + TIMEOUT_MS;
    const r = await requestOnce(u, pinned, o, deadline);
    if (r.status >= 300 && r.status < 400) {
      const loc = r.headers.location;
      if (!loc) throw new FetchBlocked("http_error", `Redirect without a location (HTTP ${r.status}).`);
      if (hop === MAX_REDIRECTS) throw new FetchBlocked("too_many_redirects", "The website redirected more than 3 times.");
      let next: URL;
      try {
        next = new URL(Array.isArray(loc) ? loc[0] : loc, u);
      } catch {
        throw new FetchBlocked("bad_url", "The website redirected to an invalid address.");
      }
      u = next;
      continue;
    }
    if (r.status >= 400) throw new FetchBlocked("http_error", `The website answered HTTP ${r.status}.`);
    const ct = String(r.headers["content-type"] ?? "").split(";")[0].trim().toLowerCase();
    if (!o.accept.some((a) => ct.startsWith(a))) throw new FetchBlocked("bad_content_type", `Unexpected content type "${ct || "none"}".`);
    return { url: u.toString(), status: r.status, contentType: ct, body: r.body, truncated: r.truncated };
  }
  throw new FetchBlocked("too_many_redirects", "The website redirected more than 3 times.");
}
