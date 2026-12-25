import type { AuthSession } from "@/lib/auth/store";
import { requireOwnerWorkspaceSession } from "@/lib/auth";
import { getLocale } from "@/lib/i18n/server";
import { marketLabels } from "@/lib/i18n/dictionaries/market";
import { marketAction, marketChoices, type MarketAction, type MarketReply } from "@/lib/team/market";
import type { Permission } from "@/lib/team/permissions";
import { MarketForm } from "./market-form";

async function submit(shop: string, task: MarketAction, previous: MarketReply | null, form: FormData): Promise<MarketReply> {
  "use server";
  const session = await requireOwnerWorkspaceSession();
  const confirmation = form.get("confirm") === "yes" ? previous?.confirmation ?? "" : "";
  const permission = task === "sync.preview" && confirmation ? "sync.apply" : task;
  try {
    return await marketAction(session, shop, permission, String(form.get("record") ?? ""), confirmation, {
      state: String(form.get("state") ?? "active"), previous: previous?.batch,
      direction: permission === "sync.apply" ? "apply" : String(form.get("direction") ?? "first"),
    });
  } catch {
    // Never serialize upstream errors, receipts, tokens or validation payloads.
    return { result: "blocked" };
  }
}

export async function Market({ session, id, keys }: { session: AuthSession; id: string; keys: Permission[] }) {
  const locale = await getLocale();
  const d = marketLabels[locale];
  const tasks = (["sales.buyer", "sections.sync", "sync.preview", "listings.push"] as const).filter(key => keys.includes(key));
  if (!tasks.length) return null;
  const parts = await Promise.all(tasks.map(async task => {
    const choices = task === "sales.buyer" || task === "listings.push"
      ? await marketChoices(session, id, task).catch(() => null) : undefined;
    return <MarketForm key={id + task} locale={locale} task={task} choices={choices}
      canApply={keys.includes("sync.apply")} action={submit.bind(null, id, task)} />;
  }));
  return <section className="space-y-4 rounded-xl border bg-card p-5">
    <h2>{d.heading}</h2>
    <div className="grid items-start gap-4 md:grid-cols-2">{parts}</div>
  </section>;
}
