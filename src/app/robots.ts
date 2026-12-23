import { MetadataRoute } from "next";

export const dynamic = "force-static";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: [
        "/imalsha-drop/",
        "/media-vault/",
        "/api/",
        "/private-media-vault/",
      ],
    },
    sitemap: "https://pathmadewa.dev/sitemap.xml",
  };
}