import { driveWorkspace } from "@/lib/i18n/dictionaries/drive-workspace";
import { driveLinked } from "@/lib/drive/connection";
import { checkAssignedDrive } from "@/lib/drive/status";
import { DriveStatus } from "./drive-status";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { Boxes, CheckCircle2, Layers, Palette, Plus, Truck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import type { AuthSession } from "@/lib/auth/store";
import { getBusinessScope } from "@/lib/business-scope";
import { prisma, platformPrisma } from "@/lib/db";
import { getLocale } from "@/lib/i18n/server";
import { assignedResources } from "@/lib/i18n/dictionaries/assigned-resources";
import { sharedLibrary } from "@/lib/i18n/dictionaries/shared-library";
import { safeSettings as fields } from "@/lib/team/resources";
import { OWNER_WORKSPACE_ID } from "@/lib/workspace";
import { readSectionSnapshot } from "@/lib/sections/remote";
import { changeAssigned, type Access } from "@/lib/team/access";
import { readAssigned } from "@/lib/team/delegate";
import { requireSharedSession } from "@/lib/team/selection";
import type { Permission } from "@/lib/team/permissions";
import { Files } from "./files";
import { Resources } from "./resources";

type Member = { session: AuthSession; id: string; keys: Permission[] };
type Text = typeof sharedLibrary.en;
const input = "rounded-lg border bg-background px-3 py-2 text-sm min-w-0";
const primary = "inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 font-medium text-primary-foreground hover:bg-primary/90";
const grid = "grid gap-3 md:grid-cols-2 2xl:grid-cols-3";

async function createProfile(id: string, form: FormData) {
  "use server";
  const actor = await requireSharedSession(id);
  form.set("action", "profiles.create");
  const result = await changeAssigned(actor, id, form).then(saved => saved ? "saved" : "blocked", () => "blocked");
  revalidatePath("/profiles");
  redirect("/profiles?result=" + result);
}

async function Profiles({ member, d }: { member: Member; d: Text }) {
  const { session, id, keys } = member;
  const create = keys.includes("profiles.create");
  const profiles = keys.includes("profiles.use") ? await readAssigned(session, id, "profiles.use", access =>
    prisma.listingProfile.findMany({
      where: access.keys.includes("profiles.create")
        ? { OR: [{ isActive: true }, { homeShopId: id }] }
        : { isActive: true },
      orderBy: [{ isActive: "desc" }, { name: "asc" }],
      select: { id: true, name: true, homeShopId: true, isActive: true },
    })) : [];
  return <div className="space-y-4">
    {create && <details className="rounded-xl border bg-card p-4">
      <summary className={primary+" cursor-pointer"}><Plus className="size-4" aria-hidden/>{d.newProfile}</summary>
      <p className="my-3 text-muted-foreground">{d.draftHint}</p>
      <form action={createProfile.bind(null, id)} className="flex flex-wrap items-end gap-3">
        <label className="grid grow gap-1">{d.profileName}<input required name="name" maxLength={140} className={input}/></label>
        <label className="grid gap-1">{d.price}<input required name="price" type="number" min="1" max="100000000" className={input}/></label>
        <button className={primary} type="submit">{d.addProfile}</button>
      </form>
    </details>}
    {keys.includes("profiles.use") && !profiles.length && <p className="rounded-xl border border-dashed p-8 text-center">{d.empty}</p>}
    <ul className={grid} data-testid="profile-cards">
      {profiles.map(profile => <li key={profile.id} className="flex items-start gap-4 rounded-xl border bg-card p-4 text-card-foreground">
        <span className="rounded-lg bg-muted p-3"><Layers className="size-5" aria-hidden/></span>
        <div className="min-w-0 grow space-y-2">
          <h2 className="break-words">{profile.name}</h2>
          <div className="flex flex-wrap gap-2">
            <Badge variant={profile.isActive ? "secondary" : "outline"}>
              {profile.isActive && <CheckCircle2 className="size-3" aria-hidden/>}
              {profile.isActive ? d.active : d.inactive}
            </Badge>
            {profile.homeShopId !== id && <Badge variant="outline">{d.shared}</Badge>}
          </div>
        </div>
      </li>)}
    </ul>
  </div>;
}

async function Sections({ member, d, locale }: { member: Member; d: Text; locale: string }) {
  const { session, id } = member;
  const saved = await readAssigned(session, id, "sections.view", access =>
    readSectionSnapshot(access.workspaceId, access.shopRecordId));
  if (!saved || !saved.sections.length) return <p className="rounded-xl border border-dashed p-8 text-center">
    {saved ? d.zeroSections : d.noSnapshot}
  </p>;
  return <Card>
    <CardHeader><CardTitle>{d.sectionName} <Badge variant="secondary">{saved.sections.length}</Badge></CardTitle>
      <CardDescription>{d.fetched} · {new Intl.DateTimeFormat(locale, {
        timeZone: "UTC", dateStyle: "medium", timeStyle: "short",
      }).format(new Date(saved.fetchedAt))} UTC</CardDescription>
    </CardHeader>
    <CardContent>
      <table className="w-full text-left [&_th]:p-3 [&_td]:p-3">
        <thead className="rounded-lg bg-muted/60 text-muted-foreground">
          <tr><th scope="col">{d.sectionName}</th><th scope="col" className="text-right">{d.sectionId}</th></tr>
        </thead>
        <tbody className="divide-y">{saved.sections.map(section => <tr key={section.id}>
          <td className="break-words font-medium">{section.title}</td>
          <td className="text-right font-mono text-xs">{section.id}</td>
        </tr>)}</tbody>
      </table>
    </CardContent>
  </Card>;
}

async function Catalog({ member, d }: { member: Member; d: Text }) {
  const { session, id } = member;
  const library = await readAssigned(session, id, "resources.use", async access => {
    const { grants } = await getBusinessScope();
    const { workspaceId } = access;
    const [models, colors, suppliers] = await Promise.all([
      grants?.CatalogModel?.length ? platformPrisma.catalogModel.findMany({
        where: { workspaceId, id: { in: grants.CatalogModel } },
        select: { name: true, code: true }, orderBy: { name: "asc" },
      }) : [],
      grants?.MockupColor?.length ? platformPrisma.mockupColor.findMany({
        where: { workspaceId, id: { in: grants.MockupColor } },
        select: { name: true, hex: true }, orderBy: { name: "asc" },
      }) : [],
      grants?.CatalogSupplier?.length ? platformPrisma.catalogSupplier.findMany({
        where: { workspaceId, id: { in: grants.CatalogSupplier } },
        select: { name: true }, orderBy: { name: "asc" },
      }) : [],
    ]);
    return [
      { name: d.models, Icon: Boxes, items: models.map(m => m.code + " · " + m.name) },
      { name: d.colors, Icon: Palette, items: colors.map(c => c.name + (c.hex ? " · " + c.hex : "")) },
      { name: d.suppliers, Icon: Truck, items: suppliers.map(s => s.name) },
    ];
  });
  return <div className="space-y-5">
    <div className="grid gap-4 md:grid-cols-3">
      {library.map(({ name, Icon, items }) => <Card key={name} size="sm">
        <CardHeader><CardTitle className="flex items-center gap-2">
          <Icon className="size-4 text-muted-foreground" aria-hidden/>{name}<Badge variant="secondary">{items.length}</Badge>
        </CardTitle></CardHeader>
        <CardContent>
          {!items.length ? <p className="text-muted-foreground">{d.empty}</p> :
            <ul className="max-h-80 divide-y overflow-auto">{items.map((item,i) =>
              <li className="break-words py-2" key={i}>{item}</li>)}</ul>}
        </CardContent>
      </Card>)}
    </div>
    <Resources {...member} page="/catalog"/>
  </div>;
}

function settingIds(text?: string) {
  if (!text) return [];
  let value: unknown;
  try { value = JSON.parse(text); } catch { return []; }
  const values: unknown[] = Array.isArray(value) ? value.slice(0, 20) : [text];
  return values.filter((v): v is string => typeof v === "string" && /^[1-9][0-9]{0,19}$/.test(v));
}

async function checkConnection(id: string) {
  "use server";
  const session = await requireSharedSession(id);
  return checkAssignedDrive(session, id).catch(() => false);
}

async function WorkspaceDrive({ session, id }: Member) {
  const d = driveWorkspace[await getLocale()];
  const connected = await readAssigned(session, id, "settings.view", async access =>
    access.isAdmin ? driveLinked() : null);
  if (connected === null) return null;
  return <Card>
    <CardHeader>
      <CardTitle>Google Drive</CardTitle>
      <CardDescription>{connected ? d.connected : d.missing}</CardDescription>
    </CardHeader>
    <CardContent className="space-y-3">
      <p className="text-muted-foreground">{d.owner}</p>
      {connected && <DriveStatus check={checkConnection.bind(null, id)}
        labels={{check: d.check, available: d.available, unavailable: d.unavailable}}/>}
    </CardContent>
  </Card>;
}

async function Settings({ member, d }: { member: Member; d: Text }) {
  const { session, id } = member;
  const labels = assignedResources[await getLocale()];
  const defaults = await readAssigned(session, id, "settings.view", async access => {
    const { shop } = await getBusinessScope();
    const { workspaceId, shopRecordId } = access;
    const key = { in: Object.values(fields) };
    const select = { key: true, value: true };
    const stored = workspaceId === OWNER_WORKSPACE_ID && shop?.source === "legacy"
      ? await platformPrisma.setting.findMany({ where: { workspaceId, key }, select })
      : await platformPrisma.authWorkspaceShopSetting.findMany({ where: { workspaceId, shopRecordId, key }, select });
    return new Map(stored.map(item => [item.key, settingIds(item.value)]));
  });
  return <div className="space-y-5">
    <Card>
      <CardHeader><CardTitle>{labels.settings}</CardTitle></CardHeader>
      <CardContent><dl className="grid gap-3 md:grid-cols-2">
        {(Object.keys(fields) as (keyof typeof fields)[]).map(key => <div key={key} className="rounded-lg bg-muted/40 p-3">
          <dt className="text-muted-foreground">{labels[key]}</dt>
          <dd className="mt-1 break-words font-mono">{defaults.get(fields[key])?.join(", ") || d.none}</dd>
        </div>)}
      </dl></CardContent>
    </Card>
    <WorkspaceDrive {...member}/>
    <Resources {...member} page="/settings"/>
  </div>;
}

export async function LibraryPage({ session, access, path }: { session: AuthSession; access: Access; path: string }) {
  const locale = await getLocale();
  const d = sharedLibrary[locale];
  const member = { session, id: access.shopRecordId, keys: access.keys };
  switch (path) {
    case "/designs":
    case "/mockup-templates":
    case "/trash":
      return <Files {...member} page={path}/>;
    case "/profiles":
      if (access.keys.includes("profiles.use") || access.keys.includes("profiles.create")) return <Profiles member={member} d={d}/>;
      break;
    case "/sections":
      if (access.keys.includes("sections.view")) return <Sections member={member} d={d} locale={locale}/>;
      break;
    case "/catalog":
      if (access.keys.includes("resources.use")) return <Catalog member={member} d={d}/>;
      break;
    case "/settings":
      if (access.keys.includes("settings.view")) return <Settings member={member} d={d}/>;
      break;
  }
  return <p role="status" className="rounded-xl border p-5">{d.unavailable}</p>;
}
