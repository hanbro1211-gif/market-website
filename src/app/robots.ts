import type { MetadataRoute } from "next";

const site = () => (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000").replace(/\/$/, "");

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/admin", "/buyer", "/contributor", "/checkout", "/auth", "/reset-password"] },
    sitemap: `${site()}/sitemap.xml`,
  };
}
