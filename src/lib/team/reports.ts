import "server-only";
import type { AuthSession } from "@/lib/auth/store";
import { platformPrisma as db } from "@/lib/db";
import { dashboardRange, currencyScale, validRange } from "@/lib/etsy/dashboard-metrics";
import { shopGrants, visibleResources } from "@/lib/resource-scope";
import { idsOf } from "@/lib/shop-groups";
import { assignments, type Access } from "./access";
import type { Prisma } from "@/generated/prisma/client";
import type { Permission } from "./permissions";
import { ownerKey } from "../owner-recent";
import { fullName, profileNames } from "../auth/profile";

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
export async function assignedReport(session: AuthSession, input: ReportParams, selectedShop?: Pick<Access, 'workspaceId' | 'shopRecordId'>) {
  const workspaceId = input.report;
  if (typeof workspaceId !== "string" || !workspaceId || workspaceId.length > 160 ||
      (input.group !== undefined && (typeof input.group !== "string" || input.group.length > 160))) return null;
  if ((input.from !== undefined || input.to !== undefined) && !validRange(input.from, input.to)) return null;
  const { from, to } = dashboardRange(input);
  return db.$transaction(async tx => {
    const assignmentsHere = (await assignments(tx, session)).filter(row => row.workspaceId === workspaceId);
    if (!assignmentsHere.length) return null;
    if (selectedShop && (workspaceId !== selectedShop.workspaceId ||
        !assignmentsHere.some(row => row.shopRecordId === selectedShop.shopRecordId && row.keys.some(key => metrics.includes(key))))) return null;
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
    const { rows, totals, show } = await metricRows(tx, workspaceId, shops, from, to);
    return { workspaceId, workspace: shops[0].workspace, choices, rows, totals, show, group: input.group ?? "", from, to };
  }, { timeout: 15_000 });
}
export type AssignedReport = NonNullable<Awaited<ReturnType<typeof assignedReport>>>;

// An overview is independent of the last shop selected in the browser.
// Resolve the opaque directory key from live grants inside the same snapshot
// as the metrics. It never grants owner privileges or broadens shop access.
export async function managedOverview(session:AuthSession, key:unknown, query:Search) {
  if(typeof key!=="string" || !/^[a-f0-9]{24}$/.test(key))return null;
  if((query.from!==undefined || query.to!==undefined) && !validRange(query.from,query.to))return null;
  const range=dashboardRange(query);
  return db.$transaction(async tx=>{
    const grants=await assignments(tx,session);
    const workspaceId=[...new Set(grants.map(shop=>shop.workspaceId))]
      .find(id=>ownerKey(session.accountId,id)===key);
    if(!workspaceId)return null;
    const shops=grants.filter(shop=>shop.workspaceId===workspaceId);
    const membership=await tx.authMembership.findFirst({
      where:{workspaceId,role:"owner",suspendedAt:null},orderBy:{accountId:"desc"},
      select:{account:{select:{firstName:true,lastName:true,displayName:true}}},
    });
    const name=membership && fullName(profileNames(membership.account));
    const workspace=shops[0].workspace;
    const owner={key,name:name && !name.includes("@")?name:workspace};
    // Keep even a design-only shop in the list. metricRows restricts each
    // query to its own permission and leaves inaccessible values null.
    const {rows,totals,show}=await metricRows(tx,workspaceId,shops,range.from,range.to);
    const count=(permission:Permission)=>shops.filter(shop=>shop.keys.includes(permission)).length;
    const coverage={
      listings:count("listings.view"),orders:count("sales.count"),revenue:count("sales.revenue"),
      cost:count("sales.cost"),profit:count("sales.profit"),
    };
    const compare=new Intl.Collator("en",{numeric:true,sensitivity:"base"}).compare;
    const sorted=rows.map((row,i)=>({...row,role:shops[i].roleName,
      financial:shops[i].keys.includes("sales.revenue")||shops[i].keys.includes("sales.cost")}))
      .sort((a,b)=>compare(a.name,b.name)||a.id.localeCompare(b.id));
    const pages=Math.ceil(sorted.length/pageSize);
    const page=Math.min(pageOf(query.page),pages);
    const top=(read:(row:Row)=>number|null)=>sorted.flatMap(row=>{
      const value=read(row);
      return value===null?[]:[{id:row.id,name:row.name,value}];
    }).sort((a,b)=>b.value-a.value).slice(0,5);
    const charts={
      listings:top(row=>row.listings),orders:top(row=>row.orders),
      money:totals.amounts.map(({currency})=>({
        currency,
        revenue:top(row=>row.amounts.find(v=>v.currency===currency)?.revenue??null),
        profit:top(row=>row.amounts.find(v=>v.currency===currency)?.profit??null),
      })),
    };
    const missingCosts=rows.some((row,i)=>shops[i].keys.includes("sales.cost")
      && row.amounts.some(v=>v.revenue!==null && v.cost===null));
    return {owner,workspace,range,coverage,totals,show,charts,missingCosts,total:rows.length,page,pages,
      rows:sorted.slice((page-1)*pageSize,page*pageSize)};
  },{timeout:15_000});
}
export type ManagedOverview=NonNullable<Awaited<ReturnType<typeof managedOverview>>>;

type SelectedShop = Pick<Access, "workspaceId" | "shopRecordId">;
type Search = Record<string, string | string[] | undefined>;
const dailyLimit = 10000;
const pageSize = 25;
const dayMs = 86_400_000;
const pageOf = (page: Search["page"]) => typeof page === "string" && /^[1-9][0-9]{0,6}$/.test(page) ? Number(page) : 1;

function daysBetween(from: string, to: string) {
  return { gte: new Date(from), lt: new Date(Date.parse(to) + dayMs) };
}

// Never expose receipt IDs, currency, paid status or timestamps to a count-only
// viewer. The trend groups only the metric the member has permission to read.
async function daily(tx: Prisma.TransactionClient, access: Access, createdAt: ReturnType<typeof daysBetween>) {
  const { workspaceId, shopRecordId, keys } = access;
  const where = { workspaceId, shopRecordId, createdAt };
  const series = new Map<string, Map<string, number>>();
  function add(code: string, timestamp: Date, amount: number) {
    const day = timestamp.toISOString().slice(0, 10);
    const entries = series.get(code) ?? new Map<string, number>();
    entries.set(day, (entries.get(day) ?? 0) + amount);
    series.set(code, entries);
  }
  if (keys.includes("sales.revenue")) {
    const rows = await tx.saleOrder.groupBy({
      by: ["createdAt", "currency"], where: { ...where, isPaid: true },
      _sum: { totalCents: true, refundCents: true }, orderBy: [{ createdAt: "asc" }, { currency: "asc" }],
      take: dailyLimit + 1,
    });
    if (rows.length > dailyLimit) return null;
    for (const row of rows) {
      if (!currencyScale(row.currency)) continue;
      add(row.currency, row.createdAt, (row._sum.totalCents ?? 0) - (row._sum.refundCents ?? 0));
    }
  } else if (keys.includes("sales.count")) {
    const rows = await tx.saleOrder.groupBy({
      by: ["createdAt"], where, _count: true, orderBy: { createdAt: "asc" }, take: dailyLimit + 1,
    });
    if (rows.length > dailyLimit) return null;
    for (const row of rows) add("", row.createdAt, row._count);
  }
  return [...series].map(([currency, values]) => ({ currency, values: Object.fromEntries(values) }));
}

async function expenseHistory(tx: Prisma.TransactionClient, access: Access) {
  if (!access.keys.includes("sales.cost")) return [];
  const { workspaceId, shopRecordId } = access;
  const where = { workspaceId, shopRecordId };
  const entries = await tx.authWorkspaceShopExpense.findMany({
    where, orderBy: [{ to: "desc" }, { from: "desc" }, { currency: "asc" }], take: 20,
    select: { from: true, to: true, currency: true, etsyFees: true, production: true, shipping: true, ads: true, other: true },
  });
  return Promise.all(entries.filter(row => currencyScale(row.currency) && validRange(row.from, row.to)).map(async row => {
    const { currency, from, to } = row;
    const cost = Number(row.etsyFees + row.production + row.shipping + row.ads + row.other);
    const paid = access.keys.includes("sales.profit") ? await tx.saleOrder.aggregate({
      where: { ...where, isPaid: true, currency, createdAt: daysBetween(from, to) },
      _sum: { totalCents: true, refundCents: true },
    }) : null;
    const cents = paid ? (paid._sum.totalCents ?? 0) - (paid._sum.refundCents ?? 0) : null;
    const profit = cents === null ? null : Math.round(cents * currencyScale(currency)! / 100) - cost;
    return { currency, from, to, cost, profit };
  }));
}

// Mirror the resource predicates used on the delegated shop pages. A shared
// color or a group grant alone never grants access to the underlying folder.
async function workCounts(tx: Prisma.TransactionClient, access: Access) {
  const { workspaceId, shopRecordId, keys } = access;
  const grants = await shopGrants(tx, workspaceId, shopRecordId,keys.includes("resources.use"),true);
  const visible = (kind: "Section" | "ListingProfile" | "LibraryMockup") => ({
    workspaceId, ...visibleResources(kind, shopRecordId, keys.includes("resources.use")?grants:{}),
  });
  return {
    designs: keys.includes("designs.view") ? await tx.section.count({ where: visible("Section") }) : null,
    profiles: keys.includes("profiles.use") ? await tx.listingProfile.count({
      where: { ...visible("ListingProfile"), isActive: true },
    }) : null,
    mockups: keys.includes("mockups.view") ? await tx.libraryMockup.count({
      where: { ...visible("LibraryMockup"), color: { workspaceId },
        ...(grants.MockupColor ? { colorId: { in: grants.MockupColor } } : {}) },
    }) : null,
    resources: keys.includes("resources.use") ? await tx.catalogModel.count({
      where: { workspaceId, id: { in: grants.CatalogModel ?? [] } },
    }) : null,
  };
}

export async function shopMetrics(session: AuthSession, selected: SelectedShop, sales: boolean, query: Search) {
  if ((query.from !== undefined || query.to !== undefined) && !validRange(query.from, query.to)) return null;
  const range = dashboardRange(query);
  return db.$transaction(async tx => {
    const [access] = await assignments(tx, session, selected.shopRecordId);
    if (!access || access.workspaceId !== selected.workspaceId || access.shopRecordId !== selected.shopRecordId) return null;
    const { workspaceId, shopRecordId, keys } = access;
    const has = (p: Permission) => keys.includes(p);
    const createdAt = daysBetween(range.from, range.to);
    const { totals, show } = await metricRows(tx, workspaceId, [access], range.from, range.to);
    const page = pageOf(query.page);
    const details = sales && has("sales.details");
    const orders = details ? await tx.saleOrder.findMany({
      where: { workspaceId, shopRecordId, createdAt },
      select: { id: true, createdAt: true, status: true, totalCents: has("sales.revenue"), currency: has("sales.revenue") },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }], skip: (page - 1) * pageSize, take: pageSize + 1,
    }) : [];
    const history = sales ? await expenseHistory(tx, access) : [];
    const series = await daily(tx, access, createdAt);
    const work = sales ? null : await workCounts(tx, access);
    return { access, totals, show, work, series, history, range, details, page, more: orders.length > pageSize,
      orders: orders.slice(0, pageSize).map(order => ({
        id: order.id, date: order.createdAt.toISOString(), status: order.status,
        amount: has("sales.revenue") && order.currency && currencyScale(order.currency)
          ? { cents: order.totalCents, currency: order.currency } : null,
      })),
    };
  }, { timeout: 15000 });
}
export type ShopMetrics = NonNullable<Awaited<ReturnType<typeof shopMetrics>>>;

export async function shopActivity(session: AuthSession, selected: SelectedShop, query: Search) {
  const { action, result, from, to } = query;
  if ([action, result, from, to].some(s => s !== undefined && (typeof s !== "string" || s.length > 160))) return null;
  if ((from || to) && !validRange(from || to, to || from)) return null;
  if (result && !["ok", "denied", "failed"].includes(String(result))) return null;
  return db.$transaction(async tx => {
    const [access] = await assignments(tx, session, selected.shopRecordId);
    if (!access || access.workspaceId !== selected.workspaceId || access.shopRecordId !== selected.shopRecordId) return null;
    const shop = access.keys.includes("activity.shop");
    if (!shop && !access.keys.includes("activity.own")) return null;
    const { workspaceId, shopRecordId } = access;
    const authorized = { workspaceId, shopRecordId, actorId: shop ? undefined : session.accountId };
    const choices = await tx.teamEvent.groupBy({ by: ["action"], where: authorized, orderBy: { action: "asc" } });
    if (action && !choices.some(c => c.action === action)) return null;
    const where = { ...authorized, action: action ? String(action) : undefined, result: result ? String(result) : undefined,
      createdAt: { gte: from ? new Date(String(from)) : undefined, lt: to ? new Date(Date.parse(String(to)) + dayMs) : undefined } };
    const count = await tx.teamEvent.count({ where });
    const pages = Math.max(1, Math.ceil(count / pageSize));
    const page = Math.min(pageOf(query.page), pages);
    const events = await tx.teamEvent.findMany({
      where, orderBy: [{ createdAt: "desc" }, { id: "desc" }], skip: (page - 1) * pageSize, take: pageSize,
      select: { action: true, result: true, createdAt: true, actorId: true },
    });
    // Audit targets may contain private emails, cross-store IDs or role names.
    return { shop, page, pages, count, choices: choices.map(c => c.action),
      events: events.map(e => ({ action: e.action, result: e.result, time: e.createdAt.toISOString(), mine: e.actorId === session.accountId })) };
  });
}
export type ShopActivity = NonNullable<Awaited<ReturnType<typeof shopActivity>>>;

async function metricRows(tx: Prisma.TransactionClient, workspaceId: string, shops: Access[], from: string, to: string) {
  const visible = new Map(shops.map(s => [s.shopRecordId, s]));
  const createdAt = daysBetween(from, to);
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
  return { rows, totals, show };
}
