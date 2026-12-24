"use client";

import { useTrackedTransition as useTransition } from "@/lib/ux/pending";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "@/lib/ux/router";
import { toast } from "sonner";
import { AlertTriangle, CheckCircle2, ExternalLink, Link2, Link2Off, PlugZap, Stethoscope, XCircle } from "lucide-react";
import type { DiagnoseLine } from "@/lib/drive/picker-diagnose";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DrivePicker, type PickedItem } from "@/components/drive/drive-picker";
import { useT } from "@/lib/i18n/client";
import {
  checkDriveRootFolderAction,
  diagnosePickerAction,
  disconnectDriveAction,
  setDriveRootFolderAction,
  testDriveAction,
  type RootFolderCandidate,
} from "./actions";
import { FeatureFolders, type FeatureFolderRow } from "./feature-folders";

const ERROR_KEYS = {
  config: "st.drive.errConfig",
  denied: "st.drive.errDenied",
  state: "st.drive.errState",
  exchange: "st.drive.errExchange",
  norefresh: "st.drive.errNorefresh",
  scope: "st.drive.errScope",
  folder: "st.drive.errFolder",
} as const;

type Props = {
  configured: boolean;
  connected: boolean;
  email: string | null;
  rootId: string | null;
  rootName: string | null;
  /** GOOGLE_REDIRECT_URI origin (kurulum adimlarinda gosterilir) */
  redirectOrigin?: string | null;
  /** GOOGLE_PICKER_API_KEY + GOOGLE_CLOUD_PROJECT_NUMBER sunucuda tanımlı mı */
  pickerConfigured: boolean;
  flash: { connected: boolean; error: string | null };
  /** Ozellik basina Drive klasorleri (Profiller, Mockup sablonlari, Yedekler) */
  featureFolders?: FeatureFolderRow[];
};

export function DriveCard({ configured, connected, email, rootId, rootName, redirectOrigin, pickerConfigured, flash, featureFolders = [] }: Props) {
  const router = useRouter();
  const t = useT();
  const [pending, startTransition] = useTransition();
  const shown = useRef(false);
  const [candidate, setCandidate] = useState<RootFolderCandidate | null>(null);
  const [moveExisting, setMoveExisting] = useState(true);
  const [diagnosis, setDiagnosis] = useState<DiagnoseLine[] | null>(null);

  function onPicked(items: PickedItem[]) {
    const item = items[0];
    if (!item) return;
    startTransition(async () => {
      const res = await checkDriveRootFolderAction(item.id);
      if (!res.ok) return void toast.error(res.error);
      if (res.data!.isCurrent) return void toast.info(t("st.drive.alreadyRoot"));
      setMoveExisting(true);
      setCandidate(res.data!);
    });
  }

  function applyRoot() {
    if (!candidate) return;
    const id = candidate.id;
    startTransition(async () => {
      const res = await setDriveRootFolderAction(id, { move: moveExisting });
      setCandidate(null);
      if (!res.ok) return void toast.error(res.error);
      const d = res.data!;
      toast.success(t("st.drive.rootSet", { name: d.name }) + (moveExisting ? t("st.drive.rootMoved", { count: d.moved.length }) : ""));
      if (d.failed.length) toast.warning(t("st.drive.notMoved", { list: d.failed.join(", ") }));
      else if (d.skipped.length) toast.message(t("st.drive.skipped", { list: d.skipped.join(", ") }));
    });
  }

  // ?gconnected=1 / ?gerror=... bilgisini bir kez göster, sonra adresi temizle.
  useEffect(() => {
    if (shown.current) return;
    if (flash.connected) {
      shown.current = true;
      toast.success(t("st.drive.okToast"));
      router.replace("/settings");
    } else if (flash.error) {
      shown.current = true;
      toast.error(t(ERROR_KEYS[flash.error as keyof typeof ERROR_KEYS] ?? "st.drive.errGeneric"));
      router.replace("/settings");
    }
  }, [flash, router, t]);

  function test() {
    startTransition(async () => {
      const res = await testDriveAction();
      if (res.ok) toast.success(t("st.drive.testOk", { name: res.data?.name ?? "" }));
      else toast.error(res.error);
    });
  }

  function diagnose() {
    startTransition(async () => {
      const res = await diagnosePickerAction();
      if (res.ok) setDiagnosis(res.data!.lines);
      else toast.error(res.error);
    });
  }

  function disconnect() {
    startTransition(async () => {
      const res = await disconnectDriveAction();
      if (res.ok) toast.success(t("st.drive.disconnected"));
      else toast.error(res.error);
    });
  }

  const status = !configured ? t("st.drive.notConfigured") : connected ? t("st.drive.connected") : t("st.drive.notConnected");

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          {t("st.drive.title")}
          <Badge variant={connected ? "default" : "secondary"}>{status}</Badge>
        </CardTitle>
        <CardDescription>{t("st.drive.description")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {!configured ? (
          <div className="space-y-2 rounded-lg border border-dashed p-4 text-sm">
            <p>{t("st.drive.setupIntro")}</p>
            <ul className="list-inside list-disc text-muted-foreground">
              <li>
                <code>GOOGLE_CLIENT_ID</code> — {t("st.drive.envClientId")}
              </li>
              <li>
                <code>GOOGLE_CLIENT_SECRET</code> — {t("st.drive.envSecret")}
              </li>
              <li>
                <code>GOOGLE_REDIRECT_URI</code> — {t("st.drive.envRedirect")} <code>http://localhost:3000/api/google/callback</code>
              </li>
            </ul>
            <p className="text-muted-foreground">{t("st.drive.readmeHint")}</p>
          </div>
        ) : !connected ? (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">{t("st.drive.scopeNote")}</p>
            {/* Düz bağlantı: Next.js'in rotayı önceden yüklemesi istenmez. */}
            <a href="/api/google/connect" className={buttonVariants()}>
              <Link2 /> {t("st.drive.connect")}
            </a>
          </div>
        ) : (
          <>
            <dl className="grid gap-2 text-sm sm:grid-cols-[10rem_1fr]">
              <dt className="text-muted-foreground">{t("st.drive.account")}</dt>
              <dd className="font-medium">{email ?? "—"}</dd>
              <dt className="text-muted-foreground">{t("st.drive.root")}</dt>
              <dd className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{rootName ?? "—"}</span>
                {rootId && (
                  <a
                    href={`https://drive.google.com/drive/folders/${rootId}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-primary underline-offset-4 hover:underline"
                  >
                    {t("st.drive.openInDrive")} <ExternalLink className="size-3.5" />
                  </a>
                )}
              </dd>
            </dl>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={test} disabled={pending}>
                <PlugZap /> {t("st.drive.test")}
              </Button>
              <DrivePicker mode="folder" title={t("st.drive.pickTitle")} label={t("st.drive.pickLabel")} disabled={pending || !pickerConfigured} onPicked={onPicked} />
              <Button variant="outline" onClick={disconnect} disabled={pending}>
                <Link2Off /> {t("st.drive.disconnect")}
              </Button>
            </div>
            {featureFolders.length > 0 && <FeatureFolders rows={featureFolders} rootName={rootName} pickerConfigured={pickerConfigured} />}
            {pickerConfigured && (
              <div className="space-y-2">
                <Button variant="ghost" size="sm" onClick={diagnose} disabled={pending}>
                  <Stethoscope /> {t("st.drive.diagnose")}
                </Button>
                {diagnosis && (
                  <ul className="space-y-1 rounded-lg border p-3 text-sm" data-testid="picker-diagnosis">
                    {diagnosis.map((l, i) => (
                      <li key={i} className="flex items-start gap-2">
                        {l.level === "ok" ? (
                          <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600" />
                        ) : l.level === "error" ? (
                          <XCircle className="mt-0.5 size-4 shrink-0 text-destructive" />
                        ) : (
                          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600" />
                        )}
                        <span>{l.text}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
            {!pickerConfigured && <PickerSetup origin={redirectOrigin ?? null} />}
            <p className="text-xs text-muted-foreground">{t("st.drive.disconnectNote")}</p>
          </>
        )}
      </CardContent>
      <Dialog open={candidate !== null} onOpenChange={(o) => !o && !pending && setCandidate(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t("st.drive.dialogTitle")}</DialogTitle>
            <DialogDescription>{t("st.drive.dialogBody", { name: candidate?.name ?? "" })}</DialogDescription>
          </DialogHeader>
          <label className="flex items-start gap-2 text-sm">
            <Checkbox checked={moveExisting} onCheckedChange={(v) => setMoveExisting(v === true)} className="mt-0.5" />
            <span>
              {t("st.drive.moveLabel")}
              <span className="block text-xs text-muted-foreground">{t("st.drive.moveHint")}</span>
            </span>
          </label>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCandidate(null)} disabled={pending}>
              {t("st.drive.cancel")}
            </Button>
            <Button onClick={applyRoot} busy={pending} disabled={pending}>
              {t("st.drive.confirm")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}

/** Picker ortam değişkenleri yokken gösterilen kurulum adımları. */
function PickerSetup({ origin }: { origin: string | null }) {
  const t = useT();
  const referrers = [origin ? `${origin}/*` : null, "http://localhost:3000/*", "https://docs.google.com/*"].filter(Boolean).join(" , ");
  return (
    <details className="rounded-lg border border-dashed p-3 text-sm">
      <summary className="cursor-pointer font-medium">{t("st.drive.pickerSetup")}</summary>
      <ol className="mt-2 list-inside list-decimal space-y-1 text-muted-foreground">
        <li>{t("st.drive.step1")}</li>
        <li>{t("st.drive.step2", { referrers })}</li>
        <li>{t("st.drive.step3")}</li>
        <li>{t("st.drive.step4")}</li>
      </ol>
    </details>
  );
}
