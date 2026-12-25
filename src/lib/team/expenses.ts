import "server-only";
import type { AuthSession } from "@/lib/auth/store";
import { platformPrisma as db } from "@/lib/db";
import { currencyScale, EXPENSE_KEYS, parseExpense, validRange } from "@/lib/etsy/dashboard-metrics";
import { assignments } from "./access";

type ExpenseKey = typeof EXPENSE_KEYS[number];
export type ExpenseEntry = {
  from: string;
  to: string;
  currency: string;
  values: Record<ExpenseKey, string>;
  total: number;
  scale: number;
  version: string;
};

export type ExpenseResult = {
  status: "loaded" | "created" | "saved" | "deleted" | "invalid" | "conflict" | "blocked";
  page: number;
  more: boolean;
  items: ExpenseEntry[];
};

const limit = 12;
const text = (form: FormData, name: string) => {
  const values = form.getAll(name);
  const first = values[0];
  return values.length === 1 && typeof first === "string" && first.length <= 64 ? first : "";
};

function parseChange(form: FormData) {
  const mode = text(form, "operation");
  const from = text(form, "from");
  const to = text(form, "to");
  const currency = text(form, "currency").trim().toUpperCase();
  const stamp = text(form, "version");
  if (!validRange(from, to) || !currencyScale(currency)) return null;
  if (mode !== "create" && mode !== "edit" && mode !== "delete") return null;
  const key = { from, to, currency };
  const version = new Date(stamp);
  if (mode !== "create" && (!Number.isFinite(+version) || version.toISOString() !== stamp)) return null;
  if (mode === "delete") return text(form, "confirm") === "yes" ? { mode, key, version } as const : null;
  const amounts = {} as Record<ExpenseKey, bigint>;
  for (const field of EXPENSE_KEYS) {
    const amount = parseExpense(text(form, field), currency);
    if (amount === null || amount > 1_000_000_000_000) return null;
    amounts[field] = BigInt(amount);
  }
  return { mode, key, version, amounts } as const;
}

// An assignment does not make the actor the owner of the seller workspace.
// Re-read the member, store and grant under the same transaction as the
// mutation. Neither a posted workspace ID nor a shop cookie selects the target.
export async function assignedExpenses(session: AuthSession, id: string, form?: FormData): Promise<ExpenseResult> {
  const blocked: ExpenseResult = { status: "blocked", page: 0, more: false, items: [] };
  if (typeof id !== "string" || !id || id.length > 160) return blocked;
  return db.$transaction(async (tx): Promise<ExpenseResult> => {
    const [access] = await assignments(tx, session, id);
    if (!access || access.shopRecordId !== id || !access.keys.includes("sales.cost") || !access.keys.includes("sales.expenses")) {
      return blocked;
    }
    const { workspaceId, shopRecordId } = access;
    const where = { workspaceId, shopRecordId };
    const page = form ? Number(text(form, "page")) : 0;
    if (!Number.isSafeInteger(page) || page < 0 || page * limit > 2_147_483_647) return { ...blocked, status: "invalid" };
    const records = tx.authWorkspaceShopExpense;
    let status: ExpenseResult["status"] = "loaded";
    if (form && text(form, "operation") !== "page") {
      const change = parseChange(form);
      if (!change) status = "invalid";
      else {
        const key = { ...where, ...change.key };
        if (change.mode === "create") {
          const exists = await records.findFirst({ where: key, select: { updatedAt: true } });
          if (exists) status = "conflict";
          else {
            await records.create({ data: { ...key, ...change.amounts } });
            status = "created";
          }
        } else {
          const current = { ...key, updatedAt: change.version };
          if (change.mode === "delete") {
            const removed = await records.deleteMany({ where: current });
            status = removed.count === 1 ? "deleted" : "conflict";
          } else {
            const updated = await records.updateMany({
              where: current, data: { ...change.amounts, updatedAt: new Date(Math.max(Date.now(), +change.version + 1)) },
            });
            status = updated.count === 1 ? "saved" : "conflict";
          }
        }
      }
      await tx.teamEvent.create({ data: {
        ...where, actorId: session.accountId, target: "assigned", action: "sales.expenses",
        result: status === "invalid" || status === "conflict" ? "failed" : "ok",
      } });
    }
    const rows = await records.findMany({
      where, skip: page * limit, take: limit + 1,
      orderBy: [{ to: "desc" }, { from: "desc" }, { currency: "asc" }],
    });
    const items = rows.slice(0, limit).map(row => {
      const scale = currencyScale(row.currency);
      if (!scale) throw new Error("Invalid currency");
      const digits = Math.log10(scale);
      const values = {} as Record<ExpenseKey, string>;
      let total = 0;
      for (const field of EXPENSE_KEYS) {
        const amount = Number(row[field]);
        values[field] = (amount / scale).toFixed(digits);
        total += amount;
      }
      return { from: row.from, to: row.to, currency: row.currency, version: row.updatedAt.toISOString(), total, scale, values };
    });
    return { items, status, more: rows.length > limit, page };
  }, { timeout: 15000 });
}
