import "server-only";
import { headers } from "next/headers";

/** Public origin of this request (respects reverse-proxy headers), e.g. https://vibetribe.apps.breezedeploy.dev */
export async function requestOrigin(): Promise<string> {
  const fixed = process.env.PUBLIC_ORIGIN || process.env.PUBLIC_URL;
  if (fixed) return fixed.replace(/\/$/, "");
  const h = await headers();
  const host = h.get("x-forwarded-host")?.split(",")[0].trim() || h.get("host") || "localhost:3000";
  const proto = h.get("x-forwarded-proto")?.split(",")[0].trim() || (host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https");
  return `${proto}://${host}`;
}
