import path from "node:path";
import { fileURLToPath } from "node:url";
import type { NextConfig } from "next";
import { permitsShopWrites } from "./src/lib/etsy/write-guard";

const nextConfig: NextConfig = {
  serverExternalPackages: ["@napi-rs/canvas", "sharp"],
  env: {
    NEXT_PUBLIC_ETSY_WRITE_UI: permitsShopWrites(process.env.VERCEL_ENV, process.env.VERCEL_GIT_COMMIT_REF)
      ? "enabled" : "disabled",
  },
  ...(process.env.VERCEL_ENV === "preview"
    ? { outputFileTracingIncludes: { "/*": ["./preview-template.db"] } }
    : {}),
  cacheComponents: true,
  partialPrefetching: true,
  experimental: {
    // .xlsx/.csv ice aktarma (en fazla 5 MB) FormData ile server action uzerinden gelir
    serverActions: { bodySizeLimit: "6mb" },
  },
  async redirects() {
    // Preserve saved/bookmarked legacy routes and query strings.
    return [
      { source: "/upload-designs", destination: "/designs?view=upload", permanent: false },
      { source: "/catalog/trim", destination: "/designs", permanent: false },
      { source: "/studio/sets", destination: "/designs", permanent: false },
      { source: "/sections/calendar", destination: "/sections", permanent: false },
      { source: "/niches", destination: "/", permanent: false },
      { source: "/ideas", destination: "/", permanent: false },
      { source: "/bulk", destination: "/listings?view=table", permanent: false },
      { source: "/mockup", destination: "/new-product?step=mockup", permanent: false },
      { source: "/katalog/vektor", destination: "/designs", permanent: false },
      { source: "/katalog/arka-plan", destination: "/designs", permanent: false },
      { source: "/katalog/markalar", destination: "/catalog", permanent: false },
      { source: "/katalog/renkler", destination: "/colors", permanent: false },
      { source: "/katalog/etsy", destination: "/catalog/categories", permanent: false },
      { source: "/katalog/kirp", destination: "/designs", permanent: false },
      { source: "/katalog/profil-olustur", destination: "/catalog/create-profile", permanent: false },
      { source: "/katalog", destination: "/catalog", permanent: false },
      { source: "/katalog/:path+", destination: "/catalog/:path+", permanent: false },
      { source: "/bolumler/takvim", destination: "/sections", permanent: false },
      { source: "/bolumler", destination: "/sections", permanent: false },
      { source: "/bolumler/:path+", destination: "/sections/:path+", permanent: false },
      { source: "/satislar/:path+", destination: "/sales", permanent: false },
      { source: "/bos-mockuplar", destination: "/mockup-templates", permanent: false },
      { source: "/tasarim-yukle", destination: "/designs?view=upload", permanent: false },
      { source: "/studyo/setler", destination: "/designs", permanent: false },
      { source: "/sistem/saglik", destination: "/system/health", permanent: false },
      { source: "/yeni-urun", destination: "/new-product", permanent: false },
      { source: "/fikirler", destination: "/", permanent: false },
      { source: "/gunluk", destination: "/activity", permanent: false },
      { source: "/nisler", destination: "/", permanent: false },
      { source: "/renkler", destination: "/colors", permanent: false },
      { source: "/satislar", destination: "/sales", permanent: false },
      { source: "/silinenler", destination: "/trash", permanent: false },
    ];
  },
  turbopack: {
    root: path.dirname(fileURLToPath(import.meta.url)),
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
