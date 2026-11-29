// Etsy Ads panelinden kopyalanan ilan tablosunu ayristirir: SAF.
// Desteklenen: baslik satirli sekme/virgul/noktali virgul ayrimli tablo (TSV/CSV). Kolonlar adlarina gore bulunur
// (EN/TR): Listing/Ilan, Views/Goruntulenme, Clicks/Tiklama, Orders/Siparis, Revenue/Gelir, Spend/Harcama.
// Ilan kimligi: hucrede /listing/<id> baglantisi ya da 9-12 haneli sayi varsa alinir.

export type AdsParsedRow = { title: string; etsyListingId: string | null; views: number; clicks: number; orders: number; revenueCents: number; spendCents: number };
export type AdsParseResult = { rows: AdsParsedRow[]; skipped: number; error: string | null };

// Basliklar ASCII kucuk harfe cevrilip eslenir (Turkce harfler: ilan, goruntulenme, tiklama...).
const COLS: Record<keyof Omit<AdsParsedRow, "etsyListingId">, RegExp> = {
  title: /^(listing|listings|item|title|ilan|ilanlar|baslik|urun)(?![a-z])/,
  views: /^(views|impressions|goruntulenme|gosterim)(?![a-z])/,
  clicks: /^(clicks|tiklama)(?![a-z])/,
  orders: /^(orders|siparis)(?![a-z])/,
  revenueCents: /^(revenue|sales|gelir|satis)(?![a-z])/,
  spendCents: /^(spend|spent|cost|harcama|maliyet)(?![a-z])/,
};

const headKey = (c: string) => c.trim().toLocaleLowerCase("tr").replace(/ı/g, "i").normalize("NFKD").replace(/[̀-ͯ]/g, "");

function splitLine(line: string, sep: string): string[] {
  if (sep !== ",") return line.split(sep).map((c) => c.trim());
  // basit CSV: tirnak icindeki virgulleri korur
  const out: string[] = [];
  let cur = "";
  let q = false;
  for (const ch of line) {
    if (ch === '"') q = !q;
    else if (ch === "," && !q) {
      out.push(cur.trim());
      cur = "";
    } else cur += ch;
  }
  out.push(cur.trim());
  return out;
}

/** "$1,234.56" / "1.234,56 $" / "12" -> sayi (bulunamazsa 0). */
export function parseNumber(raw: string): number {
  let s = raw.replace(/[^\d.,-]/g, "");
  if (!s) return 0;
  const lastDot = s.lastIndexOf(".");
  const lastComma = s.lastIndexOf(",");
  if (lastDot < 0 && lastComma >= 0 && /^-?\d{1,3}(,\d{3})+$/.test(s)) s = s.replace(/,/g, ""); // 1,200 -> binlik
  else if (lastComma > lastDot) s = s.replace(/\./g, "").replace(",", ".");
  else s = s.replace(/,/g, "");
  const n = Number(s);
  return Number.isFinite(n) ? n : 0;
}

const idOf = (cell: string): string | null => /listing\/(\d{6,13})/.exec(cell)?.[1] ?? /\b(\d{9,12})\b/.exec(cell)?.[1] ?? null;

export function parseAdsPaste(text: string): AdsParseResult {
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) return { rows: [], skipped: 0, error: "empty" };
  const sep = lines[0].includes("\t") ? "\t" : lines[0].includes(";") ? ";" : ",";
  // Baslik satiri: harcama kolonu olan ilk satir (ilk 5 satir icinde)
  let headerIdx = -1;
  let idx: Partial<Record<keyof typeof COLS, number>> = {};
  for (let i = 0; i < Math.min(5, lines.length); i++) {
    const cells = splitLine(lines[i], sep);
    const found: Partial<Record<keyof typeof COLS, number>> = {};
    cells.forEach((c, k) => {
      for (const [key, re] of Object.entries(COLS) as [keyof typeof COLS, RegExp][]) if (found[key] === undefined && re.test(headKey(c))) found[key] = k;
    });
    if (found.spendCents !== undefined && found.title !== undefined) {
      headerIdx = i;
      idx = found;
      break;
    }
  }
  if (headerIdx < 0) return { rows: [], skipped: 0, error: "noHeader" };
  const rows: AdsParsedRow[] = [];
  let skipped = 0;
  for (const line of lines.slice(headerIdx + 1)) {
    const cells = splitLine(line, sep);
    const title = (cells[idx.title!] ?? "").replace(/\s+/g, " ").trim();
    if (!title || /^(total|toplam)\b/i.test(title)) {
      skipped++;
      continue;
    }
    const num = (k: keyof typeof COLS) => (idx[k] === undefined ? 0 : parseNumber(cells[idx[k]!] ?? ""));
    rows.push({
      title: title.slice(0, 200),
      etsyListingId: cells.map(idOf).find(Boolean) ?? null,
      views: Math.round(num("views")),
      clicks: Math.round(num("clicks")),
      orders: Math.round(num("orders")),
      revenueCents: Math.round(num("revenueCents") * 100),
      spendCents: Math.round(num("spendCents") * 100),
    });
  }
  return { rows, skipped, error: rows.length ? null : "noRows" };
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** Ads satirini ilana esler: kimlik varsa o; yoksa baslik (Etsy Ads basliklari kisaltir: ayni baslangic). */
export function matchListing(title: string, candidates: readonly { etsyListingId: string; title: string }[]): string | null {
  const t = norm(title);
  if (!t) return null;
  const exact = candidates.find((c) => norm(c.title) === t);
  if (exact) return exact.etsyListingId;
  const pre = candidates.filter((c) => {
    const ct = norm(c.title);
    return t.length >= 15 && (ct.startsWith(t) || t.startsWith(ct));
  });
  const ids = new Set(pre.map((c) => c.etsyListingId));
  return ids.size === 1 ? pre[0].etsyListingId : null;
}
