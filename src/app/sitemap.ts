import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/brand";

export default function sitemap(): MetadataRoute.Sitemap {
  return ["", "/credits", "/puzzles"].map((path) => ({ url: `${SITE_URL}${path || "/"}` }));
}
