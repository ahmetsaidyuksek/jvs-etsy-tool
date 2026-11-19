// Profil varyasyonlarini GENEL modele (ListingProfile.variationsJson) kopyalar. IDEMPOTENT: dolu satirlari atlar (--force ile yeniden yazar).
// Eski sutunlara (sizeOptions, colorOptions, cellOverrides, priceVaryOn, sizeGroupPrices) DOKUNMAZ; yalnizca variationsJson yazilir.
// Her profil icin once eski cozumleme ile genel modelin TUM kombinasyonlarda ayni fiyat/maliyet/etkin sonucunu verdigi dogrulanir
// (src/lib/variations/verify.ts); fark varsa o satir YAZILMAZ ve betik hata koduyla biter.
//
// Calistirma (varsayilan: yerel dev.db):
//   npx --yes tsx@4.20.6 --tsconfig tsconfig.json scripts/migrate-variations.ts [--db dosya.db] [--dry] [--force]
// Uzak (Turso) veritabani YALNIZCA acikca istenirse: --url libsql://... --allow-remote (TURSO_AUTH_TOKEN ortam degiskeni).
// NOT: Uygulama, variationsJson bos olsa da eski sutunlardan AYNI sonucu turetir; bu betik zorunlu degil, yalnizca modeli kalicilastirir.
import { createClient } from "@libsql/client";
import { migrateProfileVariations } from "../src/lib/variations/migrate";

const args = process.argv.slice(2);
const flag = (n: string) => args.includes(n);
const opt = (n: string) => {
  const i = args.indexOf(n);
  return i >= 0 ? args[i + 1] : undefined;
};

async function main() {
  const dry = flag("--dry");
  const dbFile = opt("--db");
  const url = opt("--url") ?? (dbFile ? `file:${dbFile.replace(/\\/g, "/")}` : "file:./dev.db");
  if (!url.startsWith("file:") && !flag("--allow-remote")) {
    console.error("Uzak veritabani icin --allow-remote gerekir (varsayilan yalnizca yerel dosya).");
    process.exit(2);
  }
  const client = createClient({ url, authToken: process.env.TURSO_AUTH_TOKEN || undefined });
  const report = await migrateProfileVariations(client, { dry, force: flag("--force") });
  for (const w of report.written) {
    console.log(`${dry ? "yazilacak" : "yazildi"}: ${w.name} — ${w.variations} varyasyon, ${w.combos} kombinasyon, ${w.overrides} ozel kombinasyon, kip=${w.mode}`);
  }
  for (const s of report.skipped) console.log(`atlandi (dolu): ${s}`);
  for (const m of report.mismatched) console.error(`UYUMSUZ (yazilmadi): ${m.name}\n  ${m.issues.slice(0, 5).join("\n  ")}`);
  console.log(`${dry ? "[deneme] " : ""}${report.written.length} profil ${dry ? "yazilacak" : "yazildi"}, ${report.skipped.length} atlandi, ${report.mismatched.length} uyumsuz.`);
  if (report.mismatched.length > 0) process.exit(1);
}

main().catch((e) => {
  console.error("Hata:", e instanceof Error ? e.message : e);
  process.exit(1);
});
