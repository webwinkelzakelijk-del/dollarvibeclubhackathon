import type { MetadataRoute } from "next";
import { siteOrigin } from "@/components/world/server";

export const dynamic = "force-dynamic";

/** C-9: public pages are crawlable; private consoles, auth and APIs are not. */
export default async function robots(): Promise<MetadataRoute.Robots> {
  const origin = (await siteOrigin()).origin;
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/dashboard", "/admin", "/me", "/api/", "/oauth", "/dev", "/login"] },
    sitemap: `${origin}/sitemap.xml`,
    host: origin,
  };
}
