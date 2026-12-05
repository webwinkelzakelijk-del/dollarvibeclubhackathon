import "server-only";
import { headers } from "next/headers";

/** Public origin of this deployment (https://host), from PUBLIC_ORIGIN or the request's forwarded headers. */
export function originFrom(h: Headers): string {
  const env = process.env.PUBLIC_ORIGIN || process.env.NEXT_PUBLIC_SITE_URL;
  if (env) return env.replace(/\/+$/, "");
  const host = h.get("x-forwarded-host")?.split(",")[0].trim() || h.get("host") || "localhost:3000";
  const proto = h.get("x-forwarded-proto")?.split(",")[0].trim() || (/^(localhost|127\.|\[::1\])/.test(host) ? "http" : "https");
  return `${proto}://${host}`;
}

export async function requestOrigin(): Promise<string> {
  return originFrom(await headers());
}

export function hostOf(origin: string): string {
  return origin.replace(/^https?:\/\//, "");
}
