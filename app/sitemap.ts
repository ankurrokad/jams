import type { MetadataRoute } from "next";
import { SITE } from "@/lib/site";

export default function sitemap(): MetadataRoute.Sitemap {
  return [{ url: new URL("/", SITE.url).href, changeFrequency: "monthly", priority: 1 }];
}
