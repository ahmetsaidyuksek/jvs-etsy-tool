import "server-only";
import { prisma } from "@/lib/db";
import { loadSalesRefs } from "@/lib/sales/data";
import { resolveTransaction } from "@/lib/sales/match";
import { countsAsSale } from "@/lib/sales/parse";
import { loadRules } from "@/lib/stock/service";
import { resolveBlank, stockKey } from "@/lib/stock/resolve";
import { sortFiles, type PrintFile, type PrintLine } from "./lines";

/**
 * Acik (gonderilmemis, odenmis, iptal edilmemis) siparis kalemleri; basilmis olanlar da dahil (filtre cagirana ait).
 * Her kalem icin yerel ilan/profil, bos urun eslesmesi + stok ve yuklenmis tasarim dosyalari eklenir. Yalnizca okur.
 */
export async function loadPrintLines(): Promise<PrintLine[]> {
  const [refs, rules, products, stocks] = await Promise.all([
    loadSalesRefs(),
    loadRules(),
    prisma.blankProduct.findMany({ select: { id: true, name: true } }),
    prisma.blankStock.findMany({ select: { productId: true, color: true, size: true, quantity: true, threshold: true } }),
  ]);
  const rows = await prisma.etsyTransaction.findMany({
    where: { receipt: { isShipped: false, isPaid: true } },
    orderBy: [{ createdAt: "asc" }, { transactionId: "asc" }],
    include: { receipt: { select: { status: true, isPaid: true, shipBy: true } } },
  });
  const open = rows.filter((t) => countsAsSale(t.receipt));
  const receiptIds = [...new Set(open.map((t) => t.receiptId))];
  // Kalem sirasi: siparisin tum kalemleri uzerinden (filtre degisse de numara sabit kalsin)
  const all = receiptIds.length
    ? await prisma.etsyTransaction.findMany({ where: { receiptId: { in: receiptIds } }, select: { receiptId: true, transactionId: true }, orderBy: { transactionId: "asc" } })
    : [];
  const lineNo = new Map<string, number>();
  const counters = new Map<string, number>();
  for (const a of all) {
    const n = (counters.get(a.receiptId) ?? 0) + 1;
    counters.set(a.receiptId, n);
    lineNo.set(a.transactionId, n);
  }

  const codes = [...new Set(open.flatMap((t) => [resolveTransaction(refs.index, t).skuCode].filter((c): c is string => !!c)))];
  const fileRows = codes.length
    ? await prisma.skuFile.findMany({
        where: { sku: { code: { in: codes } }, status: "uploaded", driveFileId: { not: null } },
        select: { id: true, role: true, mimeType: true, sku: { select: { code: true } }, design: { select: { number: true } } },
      })
    : [];
  const filesByDesign = new Map<string, PrintFile[]>();
  for (const f of fileRows) {
    const k = `${f.sku.code}#${f.design.number}`;
    const arr = filesByDesign.get(k) ?? [];
    arr.push({ id: f.id, role: f.role, mimeType: f.mimeType });
    filesByDesign.set(k, arr);
  }
  const productName = new Map(products.map((p) => [p.id, p.name]));
  const stockMap = new Map(stocks.map((s) => [stockKey(s.productId, s.color, s.size), s]));

  return open.map((t) => {
    const m = resolveTransaction(refs.index, t);
    const profileId = t.profileId ?? m.profileId;
    const r = resolveBlank(rules, { profileId, color: t.color, size: t.size });
    const blank: PrintLine["blank"] = r.ok
      ? (() => {
          const s = stockMap.get(stockKey(r.productId, r.color, r.size));
          return { ok: true as const, productId: r.productId, productName: productName.get(r.productId) ?? "?", color: r.color, size: r.size, stockQty: s?.quantity ?? null, threshold: s?.threshold ?? 0 };
        })()
      : r;
    return {
      transactionId: t.transactionId,
      receiptId: t.receiptId,
      lineNo: lineNo.get(t.transactionId) ?? 1,
      createdAt: t.createdAt,
      shipBy: t.receipt.shipBy,
      sku: t.sku,
      skuCode: m.skuCode,
      designNumber: t.designNumber,
      sectionName: m.sectionName,
      profileName: m.profileName,
      color: t.color,
      size: t.size,
      quantity: t.quantity,
      personalization: t.personalization,
      printed: t.printed,
      blank,
      files: m.skuCode && t.designNumber != null ? sortFiles(filesByDesign.get(`${m.skuCode}#${t.designNumber}`) ?? []) : [],
    };
  });
}
