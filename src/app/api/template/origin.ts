/**
 * Public origin for links in generated documents. Prefers PUBLIC_URL / NEXT_PUBLIC_SITE_URL,
 * then the proxy's forwarded host, then the request URL.
 */
export function publicOrigin(req: Request): string {
  const env = process.env.PUBLIC_URL || process.env.NEXT_PUBLIC_SITE_URL || process.env.NEXT_PUBLIC_APP_URL;
  if (env) return env.replace(/\/+$/, "");
  const url = new URL(req.url);
  const host = req.headers.get("x-forwarded-host")?.split(",")[0]?.trim() || req.headers.get("host") || url.host;
  const proto = req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() || url.protocol.replace(":", "");
  return `${proto}://${host}`;
}
