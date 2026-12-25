import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireSharedSession } from "@/lib/team/selection";
import type { AuthSession } from "@/lib/auth/store";
import { getLocale } from "@/lib/i18n/server";
import { assignedResources } from "@/lib/i18n/dictionaries/assigned-resources";
import type { Permission } from "@/lib/team/permissions";
import { resourcePanel, changeResource, assignedDefaults, changeDefault } from "@/lib/team/resources";

async function update(id: string, page: "/catalog" | "/settings", form: FormData) {
  "use server";
  const session = await requireSharedSession(id);
  let result = "blocked";
  try {
    if ((page === "/settings") !== (form.get("operation") === "settings.edit")) throw new Error("Invalid target");
    if (form.get("field") === "partners") form.set("value", form.getAll("partner").join(","));
    const status = form.get("operation") === "settings.edit"
      ? await changeDefault(session, id, form)
      : await changeResource(session, id, form);
    result = status === "partial" ? "partial" : "saved";
  } catch { /* The member only sees a generic access or validation error. */ }
  const destination = page === "/settings" ? "/settings" : "/catalog";
  revalidatePath(destination);
  redirect(destination + "?result=" + result + "#shared-options");
}

const panel = "rounded-xl border bg-card p-5 space-y-3 text-sm [&_h2]:font-semibold [&_h2]:text-base [&_form]:flex [&_form]:flex-wrap [&_form]:gap-3";
const input = "rounded-md border bg-background text-foreground px-3 py-2 min-w-0 text-sm";
const submit = "rounded-md bg-primary text-primary-foreground px-4 py-2 text-sm font-medium";

export async function Resources({ session, id, keys, page }: { session: AuthSession; id: string; keys: Permission[]; page: "/catalog" | "/settings" }) {
  const d = assignedResources[await getLocale()];
  const mutate = update.bind(null, id, page);
  const settings = page === "/settings" && keys.includes("settings.edit") ? await assignedDefaults(session, id) : [];
  const items = page === "/catalog" && keys.includes("resources.use") && keys.some(k => k === "resources.share" || k === "resources.copy" || k === "resources.edit")
    ? await resourcePanel(session, id) : [];
  if (!settings.length && !items.length) return null;
  return <div id="shared-options" className="space-y-5 scroll-mt-20">
    {!!items.length && <section className={panel}>
      <h2 className="font-semibold text-base">{d.title}</h2>
      {items.map(item => {
        const fields = <><input type="hidden" name="kind" value={item.kind}/><input type="hidden" name="record" value={item.id}/></>;
        return <details key={item.kind + ":" + item.id} className="border-t py-3">
          <summary className="cursor-pointer break-words font-medium hover:text-primary"><span className="text-muted-foreground">{d[item.kind]}</span> · {item.name}</summary>
          {item.copy && <form action={mutate} className="mt-3">
            {fields}<button type="submit" name="operation" value="resources.copy" className={submit}>{d.copy}</button>
          </form>}
          {item.edit && <form action={mutate} className="mt-4 flex flex-wrap items-end gap-2 rounded-lg bg-muted/50 p-3">
            {fields}<input type="hidden" name="revision" value={item.edit.revision}/>
            <label className="grid gap-1 grow">{d.name}
              <input className={input} name="name" required maxLength={80} defaultValue={item.name}/>
            </label>
            <p className="w-full text-muted-foreground">{d.impact} · {item.edit.named.join(", ")}
              {item.edit.others > 0 && " · " + item.edit.others + " " + d.private}
            </p>
            <label className="flex w-full items-center gap-2"><input type="checkbox" required name="confirm" value="yes"/>{d.confirm}</label>
            <button type="submit" className={submit} name="operation" value="resources.edit">{d.edit}</button>
          </form>}
          {!!item.targets.length && <form action={mutate} className="mt-4 flex flex-wrap items-end gap-2">
            {fields}
            <label className="grid gap-1 grow">{d.destination}
              <select className={input} name="destination" defaultValue="" required>
                <option value="" disabled>—</option>
                {item.targets.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </label>
            <button type="submit" name="operation" value="resources.share" className={submit}>{d.share}</button>
            <p className="w-full text-muted-foreground">{d.shareHint}</p>
          </form>}
        </details>;
      })}
    </section>}
    {!!settings.length && <section className={panel}>
      <h2 className="font-semibold text-base">{d.settings}</h2>
      <p className="text-muted-foreground">{d.limits}</p>
      {settings.map(s => <form action={mutate} className="flex flex-wrap items-end gap-2 border-t py-4" key={s.field}>
        <input type="hidden" name="field" value={s.field}/>
        <fieldset className="grid gap-1 grow"><legend>{d[s.field]}</legend>
          {s.field === "partners" ? <div className="flex max-h-36 flex-wrap gap-3 overflow-auto py-1">
            {Array.from(new Set([...s.options, ...s.value.split(", ").filter(Boolean)])).map(value =>
              <label key={value} className="flex gap-2 items-center font-mono">
                <input type="checkbox" name="partner" value={value} defaultChecked={s.value.split(", ").includes(value)}/>{value}
              </label>)}
            {!s.options.length && !s.value && <span className="text-muted-foreground">—</span>}
          </div> : <select aria-label={d[s.field]} className={input} defaultValue={s.value} name="value">
            <option value="">—</option>
            {Array.from(new Set([...s.options, ...s.value ? [s.value] : []])).map(value =>
              <option key={value} value={value}>{value}</option>)}
          </select>}
        </fieldset>
        <button type="submit" name="operation" value="settings.edit" className={submit}>{d.save}</button>
      </form>)}
    </section>}
  </div>;
}
