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
    // "Toplu Duzenle" Ilanlar sayfasinin tablo gorunumu oldu; sorgu parametreleri aynen aktarilir
    // (eski ?filter=unsynced|error /listings'te sync filtresine cevrilir).
    // "Tasarim Yukle" sayfasi "Yeni urun" sihirbazinin 1. adimi oldu.
    return [
      { source: "/bulk", destination: "/listings?view=table", permanent: false },
      // "Vektore cevir" -> "Arka plan temizle" -> "Bosluk kirp" (yalnizca kirpma kaldi).
      { source: "/katalog/vektor", destination: "/katalog/kirp", permanent: false },
      { source: "/katalog/markalar", destination: "/katalog", permanent: false },
      { source: "/mockup", destination: "/yeni-urun?step=mockup", permanent: false },
      { source: "/katalog/arka-plan", destination: "/katalog/kirp", permanent: false },
      // Eski Satislar panelinin alt sayfalari kaldirildi; yeni sade Satislar sayfasi /satislar.
      { source: "/satislar/:path+", destination: "/satislar", permanent: false },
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
