import "server-only";
import type { AuthSession } from "@/lib/auth/store";
import { platformPrisma as db } from "@/lib/db";
import { dashboardRange, currencyScale, validRange } from "@/lib/etsy/dashboard-metrics";
import { idsOf } from "@/lib/shop-groups";
import { assignments, type Access } from "./access";
import type { Permission } from "./permissions";

export type ReportParams = { report?: string; group?: string; from?: string; to?: string };
const metrics: Permission[] = ["sales.count", "sales.revenue", "sales.cost", "sales.profit", "listings.view"];

export function reportWorkspaces(shops: Access[]) {
  const unique = new Map<string, string>();
  for (const shop of shops) {
    if (metrics.some(key => shop.keys.includes(key))) unique.set(shop.workspaceId, shop.workspace);
  }
  return [...unique].map(([id, name]) => ({ id, name }));
}

type Amounts = {
  currency: string;
  revenue: number | null;
  cost: number | null;
  profit: number | null;
};
type Row = {
  id: string;
  name: string;
  orders: number | null;
  listings: number | null;
  amounts: Amounts[];
};

// A zero is a measured zero. Keep unreadable cells and missing expenses null.
// Derive profit on an individual authorized row, never by subtracting two
// workspace totals whose permissions can cover different sets of shops.
function reportTotals(rows: Row[]) {
  const totals = new Map<string, Amounts>();
  for (const row of rows) {
    for (const item of row.amounts) {
      const sum = totals.get(item.currency) ?? { currency: item.currency, revenue: null, cost: null, profit: null };
      for (const key of ["revenue", "cost", "profit"] as const) {
        if (item[key] !== null) sum[key] = (sum[key] ?? 0) + item[key];
      }
      totals.set(item.currency, sum);
    }
  }
  const sum = (field: "orders" | "listings") => rows.some(row => row[field] !== null)
    ? rows.reduce((total, row) => total + (row[field] ?? 0), 0) : null;
  return { orders: sum("orders"), listings: sum("listings"), amounts: [...totals.values()] };
}

async function batches<T>(ids:string[],read:(ids:string[])=>Promise<T[]>) {
  const result:T[]=[];
  for(let offset=0;offset<ids.length;offset+=400)result.push(...await read(ids.slice(offset,offset+400)));
  return result;
}

// Resolve the assignment, active shop registry, membership and group in one
// transaction. A URL identifies a report, never its list of allowed shops.
export async function assignedReport(session: AuthSession, input: ReportParams) {
  const workspaceId = input.report;
  if (typeof workspaceId !== "string" || !workspaceId || workspaceId.length > 160 ||
      (input.group !== undefined && (typeof input.group !== "string" || input.group.length > 160))) return null;
  if ((input.from !== undefined || input.to !== undefined) && !validRange(input.from, input.to)) return null;
  const { from, to } = dashboardRange(input);
  const createdAt = { gte: new Date(from), lt: new Date(Date.parse(to) + 86400000) };
  return db.$transaction(async tx => {
    const assignmentsHere = (await assignments(tx, session)).filter(row => row.workspaceId === workspaceId);
    if (!assignmentsHere.length) return null;
    const visible = new Map(assignmentsHere.map(shop => [shop.shopRecordId, shop]));
    const groups = await tx.shopGroup.findMany({
      where: { workspaceId }, orderBy: { id: "asc" }, select: { id: true, name: true, shopIds: true },
    });
    // Do not transfer raw membership arrays, hidden names or hidden shop counts.
    const choices: { id: string; name: string | null }[] = [];
    let selected: Access[] | undefined = input.group ? undefined : [...visible.values()];
    for (const group of groups) {
      const ids = idsOf(group.shopIds);
      const members = ids.flatMap(id => visible.get(id) ?? []);
      if (!members.some(row => row.keys.some(key => metrics.includes(key)))) continue;
      choices.push({ id: group.id, name: members.length === ids.length ? group.name : null });
      if (group.id === input.group) selected = members;
    }
    if (!selected) return null;
    const shops = selected.filter(shop => shop.keys.some(key => metrics.includes(key)));
    if (!shops.length) return null;
    function permitted(permission: Permission) {
      return shops.filter(shop => shop.keys.includes(permission)).map(shop => shop.shopRecordId);
    }
    const countIds = permitted("sales.count");
    const revenueIds = permitted("sales.revenue");
    const costIds = permitted("sales.cost");
    const listingIds = permitted("listings.view");
    // Each SQL predicate independently intersects the workspace with a
    // server-built set of grants. Bound each IN list below SQLite’s parameter limit.
    const counts = await batches(countIds, ids=>tx.saleOrder.groupBy({
      by: ["shopRecordId"], where: { workspaceId, shopRecordId: { in: ids }, createdAt }, _count: true,
    }));
    const listings = await batches(listingIds, ids=>tx.listing.groupBy({
      by: ["shopRecordId"], where: { workspaceId, shopRecordId: { in: ids } }, _count: true,
    }));
    const paid = await batches(revenueIds, ids=>tx.saleOrder.groupBy({
      by: ["shopRecordId", "currency"], where: { workspaceId, shopRecordId: { in: ids }, createdAt, isPaid: true },
      _sum: { totalCents: true, refundCents: true },
    }));
    const expenses = await batches(costIds, ids=>tx.authWorkspaceShopExpense.findMany({
      where: { workspaceId, shopRecordId: { in: ids }, from, to },
      select: { shopRecordId: true, currency: true, etsyFees: true, production: true, shipping: true, ads: true, other: true },
    }));
    const countMap = new Map(counts.map(row => [row.shopRecordId, row._count]));
    const listingMap = new Map(listings.map(row => [row.shopRecordId, row._count]));
    const amounts = new Map<string, Map<string, Amounts>>();
    function line(id: string, currency: string) {
      const byCurrency = amounts.get(id) ?? new Map<string, Amounts>();
      amounts.set(id, byCurrency);
      const value = byCurrency.get(currency) ?? { currency, revenue: null, cost: null, profit: null };
      byCurrency.set(currency, value);
      return value;
    }
    for (const payment of paid) {
      const scale = currencyScale(payment.currency);
      if (!scale) continue;
      // Orders store hundredths even for currencies with 0 or 3 fraction
      // digits. Shop expenses use the currency's native minor unit.
      const cents = (payment._sum.totalCents ?? 0) - (payment._sum.refundCents ?? 0);
      line(payment.shopRecordId, payment.currency).revenue = Math.round(cents * scale / 100);
    }
    for (const entry of expenses) {
      if (!currencyScale(entry.currency)) continue;
      const value = line(entry.shopRecordId, entry.currency);
      value.cost = Number(entry.etsyFees + entry.production + entry.shipping + entry.ads + entry.other);
      const member = visible.get(entry.shopRecordId);
      if (member?.keys.includes("sales.profit") && member.keys.includes("sales.revenue") && member.keys.includes("sales.cost")) {
        value.profit = (value.revenue ?? 0) - value.cost;
      }
    }
    const rows: Row[] = shops.map(shop => ({
      id: shop.shopRecordId, name: shop.name,
      orders: shop.keys.includes("sales.count") ? countMap.get(shop.shopRecordId) ?? 0 : null,
      listings: shop.keys.includes("listings.view") ? listingMap.get(shop.shopRecordId) ?? 0 : null,
      amounts: [...(amounts.get(shop.shopRecordId)?.values() ?? [])].sort((a, b) => a.currency.localeCompare(b.currency)),
    }));
    const totals = reportTotals(rows);
    // Do not display an apparently complete profit if even one participating
    // shop has known revenue but no expense entry for that currency/period.
    const incomplete = new Set<string>();
    for (const row of rows) {
      if (!visible.get(row.id)?.keys.includes("sales.profit")) continue;
      for (const value of row.amounts) if (value.cost === null) incomplete.add(value.currency);
    }
    for (const value of totals.amounts) if (incomplete.has(value.currency)) value.profit = null;
    totals.amounts.sort((a, b) => a.currency.localeCompare(b.currency));
    const show = {
      revenue: revenueIds.length > 0, cost: costIds.length > 0, profit: permitted("sales.profit").length > 0,
    };
    return { workspaceId, workspace: shops[0].workspace, choices, rows, totals, show, group: input.group ?? "", from, to };
  }, { timeout: 15_000 });
}
export type AssignedReport = NonNullable<Awaited<ReturnType<typeof assignedReport>>>;
