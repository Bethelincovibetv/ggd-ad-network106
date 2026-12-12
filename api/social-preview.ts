import fs from "node:fs";
import path from "node:path";

type HandlerRequest = {
  method?: string;
  url?: string;
  query?: Record<string, string | string[] | undefined>;
  headers: Record<string, string | string[] | undefined>;
};
type HandlerResponse = {
  status: (code: number) => HandlerResponse;
  setHeader: (name: string, value: string) => void;
  send: (body: string) => void;
  type: (value: string) => HandlerResponse;
};

const FALLBACK_SUPABASE_URL = "https://sdgxpquruczhkpyhjaxn.supabase.co";
const FALLBACK_SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InNkZ3hwcXVyY3poa3B5aGpheG4iLCJyb2xlIjoiYW5vbiIsImlhdCI6MTc3ODc0MDkxMiwiZXhwIjoyMDk0MzE2OTEyfQ.HwJv2cazvcLAbN1YkiwrMZ07HA5Kt0jq-OSUHQ3BB20";

function escapeHtml(value: unknown): string {
  return String(value ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\"/g, "&quot;").replace(/'/g, "&#39;");
}

function setMeta(html: string, attribute: "name" | "property", key: string, value: string): string {
  const matcher = new RegExp('<meta[^>]*' + attribute + '=\\"' + key + '\\"[^>]*>', "gi");
  const tag = '<meta ' + attribute + '=\\"' + key + '\\" content=\\"' + escapeHtml(value) + '\\" />';
  return html.replace(matcher, "").replace(/<\\/head>/i, "  " + tag + "\n</head>");
}

function getSupabaseConfig() {
  const url = (process.env.VITE_SUPABASE_URL || FALLBACK_SUPABASE_URL).replace(/\\/$/, "");
  const key = process.env.VITE_SUPABASE_PUBLISHABLE_KEY || process.env.VITE_SUPABASE_ANON_KEY || FALLBACK_SUPABASE_ANON_KEY;
  return { url, key };
}

async function getSettings(): Promise<Record<string, string>> {
  try {
    const { url, key } = getSupabaseConfig();
    const query = "select=key,value&key=in.(default_social_preview_image,admin_logo_url)";
    const response = await fetch(url + "/rest/v1/app_settings?" + query, {
      headers: { apikey: key, Authorization: "Bearer " + key },
      signal: AbortSignal.timeout(4500),
    });
    if (!response.ok) return {};
    const rows = await response.json();
    return Array.isArray(rows) ? Object.fromEntries(rows.map((row: any) => [String(row.key), String(row.value ?? "")])) : {};
  } catch (error) {
    console.warn("[Social Preview] Settings lookup failed:", error);
    return {};
  }
}

function absoluteImage(value: string, origin: string): string {
  const image = value.trim();
  if (!image) return "";
  if (/^https?:\\/\\//i.test(image)) return image;
  return origin + (image.startsWith("/") ? image : "/" + image);
}

export default async function handler(req: HandlerRequest, res: HandlerResponse) {
  if (req.method && req.method !== "GET" && req.method !== "HEAD") {
    res.status(405).send("Method not allowed");
    return;
  }

  try {
    const distIndex = path.join(process.cwd(), "dist", "index.html");
    let html = fs.readFileSync(distIndex, "utf8");
    const forwardedHost = req.headers["x-forwarded-host"] || req.headers.host || "ggdadnetwork.com.ng";
    const host = Array.isArray(forwardedHost) ? forwardedHost[0] : forwardedHost;
    const forwardedProto = req.headers["x-forwarded-proto"] || "https";
    const protocol = Array.isArray(forwardedProto) ? forwardedProto[0] : forwardedProto;
    const origin = (process.env.PUBLIC_APP_URL || protocol + "://" + host).replace(/\\/$/, "");
    const rawPath = req.query?.path;
    const pathName = (Array.isArray(rawPath) ? rawPath[0] : rawPath) || "/";
    const safePath = pathName.startsWith("/") ? pathName : "/" + pathName;
    const canonicalUrl = origin + safePath;
    const settings = await getSettings();

    // Admin-uploaded social artwork takes priority. The platform's actual uploaded
    // brand logo is the fallback; the PWA icon is not used as social artwork.
    const configuredSocialImage = absoluteImage(settings.default_social_preview_image || "", origin);
    const platformLogo = absoluteImage(settings.admin_logo_url || "", origin);
    const defaultImage = configuredSocialImage || platformLogo || origin + "/assets/ggd-logo.png";

    let title = "GGD Ad Network | Every Business Deserves Visibility";
    let description = "A local advertising network powered by people, connections and trust. Promote your business, reach local audiences and discover products and services across Nigeria.";
    let image = defaultImage;
    let ogType = "website";
    const parts = safePath.split("/").filter(Boolean);

    if (parts[0] === "product" && parts[1]) {
      const { url, key } = getSupabaseConfig();
      const response = await fetch(url + "/rest/v1/business_listings?select=*&id=eq." + encodeURIComponent(decodeURIComponent(parts[1])), {
        headers: { apikey: key, Authorization: "Bearer " + key },
        signal: AbortSignal.timeout(4500),
      });
      const rows = response.ok ? await response.json() : [];
      const listing = Array.isArray(rows) ? rows[0] : null;
      if (listing) {
        title = String(listing.title || "Business listing") + " | GGD Ad Network";
        description = String(listing.description || listing.long_description || "Discover this product or service on GGD Ad Network.").replace(/\\s+/g, " ").slice(0, 200);
        const listingImage = listing.image_url || (Array.isArray(listing.extra_images) ? listing.extra_images[0] : "");
        if (typeof listingImage === "string" && listingImage.trim()) image = absoluteImage(listingImage, origin) || defaultImage;
        ogType = listing.listing_type === "service" ? "website" : "product";
      }
    } else if (["business", "b", "user"].includes(parts[0]) && parts[1]) {
      const { url, key } = getSupabaseConfig();
      const column = parts[0] === "b" ? "business_slug" : parts[0] === "user" ? "user_id" : "id";
      const table = parts[0] === "business" ? "business_profiles" : "profiles";
      const select = parts[0] === "business" ? "*" : "user_id,business_name,display_name,business_logo_url,avatar_url";
      const response = await fetch(url + "/rest/v1/" + table + "?select=" + select + "&" + column + "=eq." + encodeURIComponent(decodeURIComponent(parts[1])), {
        headers: { apikey: key, Authorization: "Bearer " + key },
        signal: AbortSignal.timeout(4500),
      });
      const rows = response.ok ? await response.json() : [];
      const profile = Array.isArray(rows) ? rows[0] : null;
      if (profile) {
        const businessName = profile.business_name || profile.display_name || "Local Business";
        title = businessName + " | Business Profile on GGD Ad Network";
        description = String(profile.description || profile.business_description || "Discover " + businessName + " on GGD Ad Network.").replace(/\\s+/g, " ").slice(0, 200);
        const candidate = profile.cover_image_url || profile.logo_url || profile.business_logo_url || profile.avatar_url;
        if (typeof candidate === "string" && candidate.trim()) image = absoluteImage(candidate, origin) || defaultImage;
      }
    }

    html = html.replace(/<title>[\\s\\S]*?<\\/title>/i, "<title>" + escapeHtml(title) + "</title>");
    html = setMeta(html, "name", "description", description);
    html = setMeta(html, "property", "og:type", ogType);
    html = setMeta(html, "property", "og:site_name", "GGD Ad Network");
    html = setMeta(html, "property", "og:title", title);
    html = setMeta(html, "property", "og:description", description);
    html = setMeta(html, "property", "og:url", canonicalUrl);
    html = setMeta(html, "property", "og:image", image);
    html = setMeta(html, "property", "og:image:alt", title);
    html = setMeta(html, "name", "twitter:card", "summary_large_image");
    html = setMeta(html, "name", "twitter:title", title);
    html = setMeta(html, "name", "twitter:description", description);
    html = setMeta(html, "name", "twitter:image", image);
    html = setMeta(html, "name", "twitter:image:alt", title);
    html = html.replace(/<link\\s+rel=\\"canonical\\"[^>]*>/i, '<link rel="canonical" href="' + escapeHtml(canonicalUrl) + '" />');

    res.setHeader("Cache-Control", "public, max-age=0, s-maxage=60, stale-while-revalidate=120");
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.send(html);
  } catch (error) {
    console.error("[Social Preview] HTML rendering failed:", error);
    res.status(500).send("Unable to render social preview metadata.");
  }
}
