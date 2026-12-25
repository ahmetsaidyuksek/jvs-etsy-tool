import { revalidatePath } from "next/cache";
import { requireOwnerWorkspaceSession } from "@/lib/auth";
import type { AuthSession } from "@/lib/auth/store";
import { getLocale } from "@/lib/i18n/server";
import { assignedExpenses, type ExpenseResult } from "@/lib/team/expenses";
import { ExpenseEditor } from "./expense-editor";

async function submit(shop: string, actor: string, _previous: ExpenseResult, form: FormData): Promise<ExpenseResult> {
  "use server";
  const session = await requireOwnerWorkspaceSession();
  const blocked: ExpenseResult = { status: "blocked", items: [], page: 0, more: false };
  if (session.accountId !== actor) return blocked;
  const reply = await assignedExpenses(session, shop, form).catch(() => blocked);
  if (reply.status === "created" || reply.status === "saved" || reply.status === "deleted") {
    revalidatePath("/assigned");
  }
  return reply;
}

export async function Expenses({ session, id }: { session: AuthSession; id: string }) {
  const [locale, initial] = await Promise.all([getLocale(), assignedExpenses(session, id)]);
  if (initial.status === "blocked") return null;
  return <ExpenseEditor key={id} initial={initial} locale={locale} action={submit.bind(null, id, session.accountId)} />;
}
