import path from "node:path";
import { fileURLToPath } from "node:url";
import type { NextConfig } from "next";
import { permitsShopWrites } from "./src/lib/etsy/write-guard";

const nextConfig: NextConfig = {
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
      { source: "/bulk", destination: "/listings?view=table", permanent: false },
      { source: "/mockup", destination: "/new-product?step=mockup", permanent: false },
      { source: "/katalog/vektor", destination: "/catalog/trim", permanent: false },
      { source: "/katalog/arka-plan", destination: "/catalog/trim", permanent: false },
      { source: "/katalog/markalar", destination: "/catalog", permanent: false },
      { source: "/katalog/renkler", destination: "/colors", permanent: false },
      { source: "/katalog/etsy", destination: "/catalog/categories", permanent: false },
      { source: "/katalog/kirp", destination: "/catalog/trim", permanent: false },
      { source: "/katalog/profil-olustur", destination: "/catalog/create-profile", permanent: false },
      { source: "/katalog", destination: "/catalog", permanent: false },
      { source: "/katalog/:path+", destination: "/catalog/:path+", permanent: false },
      { source: "/bolumler/takvim", destination: "/sections/calendar", permanent: false },
      { source: "/bolumler", destination: "/sections", permanent: false },
      { source: "/bolumler/:path+", destination: "/sections/:path+", permanent: false },
      { source: "/satislar/:path+", destination: "/sales", permanent: false },
      { source: "/bos-mockuplar", destination: "/mockup-templates", permanent: false },
      { source: "/tasarim-yukle", destination: "/upload-designs", permanent: false },
      { source: "/studyo/setler", destination: "/studio/sets", permanent: false },
      { source: "/sistem/saglik", destination: "/system/health", permanent: false },
      { source: "/yeni-urun", destination: "/new-product", permanent: false },
      { source: "/fikirler", destination: "/ideas", permanent: false },
      { source: "/gunluk", destination: "/activity", permanent: false },
      { source: "/nisler", destination: "/niches", permanent: false },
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
