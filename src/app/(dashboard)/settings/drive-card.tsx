"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { AlertTriangle, CheckCircle2, ExternalLink, Link2, Link2Off, PlugZap, Stethoscope, XCircle } from "lucide-react";
import type { DiagnoseLine } from "@/lib/drive/picker-diagnose";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DrivePicker, type PickedItem } from "@/components/drive/drive-picker";
import {
  checkDriveRootFolderAction,
  diagnosePickerAction,
  disconnectDriveAction,
  setDriveRootFolderAction,
  testDriveAction,
  type RootFolderCandidate,
} from "./actions";

const ERROR_MESSAGES: Record<string, string> = {
  config: "Google yapılandırması eksik (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET / GOOGLE_REDIRECT_URI).",
  denied: "Google erişim izni verilmedi.",
  state: "Güvenlik doğrulaması başarısız oldu. Lütfen tekrar deneyin.",
  exchange: "Google ile bağlantı kurulamadı. Lütfen tekrar deneyin.",
  norefresh:
    "Google yenileme jetonu vermedi. myaccount.google.com/permissions adresinden bu uygulamanın erişimini kaldırın, sonra yeniden bağlanın.",
  scope: "Drive izni verilmedi. Bağlanırken Drive dosyaları iznini işaretlediğinizden emin olun.",
  folder: "Bağlandı ancak Drive'da kök klasör oluşturulamadı. 'Bağlantıyı test et' ile tekrar deneyin.",
};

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
};

export function DriveCard({ configured, connected, email, rootId, rootName, redirectOrigin, pickerConfigured, flash }: Props) {
  const router = useRouter();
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
      if (res.data!.isCurrent) return void toast.info("Bu klasör zaten ana klasör.");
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
      toast.success(`Ana klasör: ${d.name}.${moveExisting ? ` Taşınan: ${d.moved.length}.` : ""}`);
      if (d.failed.length) toast.warning(`Taşınamayan klasörler (olduğu yerde kaldı): ${d.failed.join(", ")}`);
      else if (d.skipped.length) toast.message(`Atlanan (zaten yeni klasörde ya da elle taşınmış): ${d.skipped.join(", ")}`);
    });
  }

  // ?gconnected=1 / ?gerror=... bilgisini bir kez göster, sonra adresi temizle.
  useEffect(() => {
    if (shown.current) return;
    if (flash.connected) {
      shown.current = true;
      toast.success("Google Drive bağlandı.");
      router.replace("/settings");
    } else if (flash.error) {
      shown.current = true;
      toast.error(ERROR_MESSAGES[flash.error] ?? "Google bağlantısı sırasında bir hata oluştu.");
      router.replace("/settings");
    }
  }, [flash, router]);

  function test() {
    startTransition(async () => {
      const res = await testDriveAction();
      if (res.ok) toast.success(`Bağlantı başarılı. Kök klasör: ${res.data?.name}`);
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
      if (res.ok) toast.success("Google bağlantısı kesildi. Drive'daki dosyalarınız olduğu gibi kalır.");
      else toast.error(res.error);
    });
  }

  const status = !configured ? "Yapılandırılmadı" : connected ? "Bağlı" : "Bağlı değil";

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          Google Drive
          <Badge variant={connected ? "default" : "secondary"}>{status}</Badge>
        </CardTitle>
        <CardDescription>
          Yüklediğiniz tasarımlar kendi Google Drive hesabınızda saklanır. Uygulama yalnızca kendi oluşturduğu klasör ve
          dosyaları görür.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {!configured ? (
          <div className="space-y-2 rounded-lg border border-dashed p-4 text-sm">
            <p>Google ile bağlanmak için aşağıdaki ortam değişkenlerini ayarlayıp uygulamayı yeniden başlatın:</p>
            <ul className="list-inside list-disc text-muted-foreground">
              <li>
                <code>GOOGLE_CLIENT_ID</code> — OAuth istemci kimliği
              </li>
              <li>
                <code>GOOGLE_CLIENT_SECRET</code> — OAuth istemci sırrı
              </li>
              <li>
                <code>GOOGLE_REDIRECT_URI</code> — örn. <code>http://localhost:3000/api/google/callback</code>
              </li>
            </ul>
            <p className="text-muted-foreground">Adım adım anlatım için README&apos;deki &quot;Google Drive&quot; bölümüne bakın.</p>
          </div>
        ) : !connected ? (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              İzin yalnızca <span className="font-medium text-foreground">bu uygulamanın oluşturduğu</span> dosya ve klasörlerle
              sınırlıdır; Drive&apos;ınızdaki diğer dosyalara erişilmez. Bağlanınca Drive&apos;ınızın kökünde
              &quot;Etsy Tasarımları&quot; klasörü oluşturulur.
            </p>
            {/* Düz bağlantı: Next.js'in rotayı önceden yüklemesi istenmez. */}
            <a href="/api/google/connect" className={buttonVariants()}>
              <Link2 /> Google ile Bağlan
            </a>
          </div>
        ) : (
          <>
            <dl className="grid gap-2 text-sm sm:grid-cols-[10rem_1fr]">
              <dt className="text-muted-foreground">Hesap</dt>
              <dd className="font-medium">{email ?? "—"}</dd>
              <dt className="text-muted-foreground">Kök klasör</dt>
              <dd className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{rootName ?? "—"}</span>
                {rootId && (
                  <a
                    href={`https://drive.google.com/drive/folders/${rootId}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-primary underline-offset-4 hover:underline"
                  >
                    Drive&apos;da aç <ExternalLink className="size-3.5" />
                  </a>
                )}
              </dd>
            </dl>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={test} disabled={pending}>
                <PlugZap /> Bağlantıyı test et
              </Button>
              <DrivePicker mode="folder" title="Ana klasörü seçin" label="Ana klasörü seç" disabled={pending || !pickerConfigured} onPicked={onPicked} />
              <Button variant="outline" onClick={disconnect} disabled={pending}>
                <Link2Off /> Bağlantıyı kes
              </Button>
            </div>
            {pickerConfigured && (
              <div className="space-y-2">
                <Button variant="ghost" size="sm" onClick={diagnose} disabled={pending}>
                  <Stethoscope /> Picker anahtarını test et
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
            <p className="text-xs text-muted-foreground">
              Bağlantıyı kesmek Drive&apos;daki dosya ve klasörleri silmez; yalnızca uygulamanın erişimini kaldırır.
            </p>
          </>
        )}
      </CardContent>
      <Dialog open={candidate !== null} onOpenChange={(o) => !o && !pending && setCandidate(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Ana klasör değiştirilsin mi?</DialogTitle>
            <DialogDescription>
              Yeni ana klasör: <span className="font-medium text-foreground">{candidate?.name}</span>. Yeni bölümler ve klasörler
              buraya açılır.
            </DialogDescription>
          </DialogHeader>
          <label className="flex items-start gap-2 text-sm">
            <Checkbox checked={moveExisting} onCheckedChange={(v) => setMoveExisting(v === true)} className="mt-0.5" />
            <span>
              Mevcut klasörleri yeni ana klasöre taşı
              <span className="block text-xs text-muted-foreground">
                Bölüm klasörleri ve _Profiller taşınır; hiçbir şey silinmez. Eski ana klasör Drive&apos;da boş olarak kalır. Seçmezseniz
                mevcut klasörler olduğu yerde kalır.
              </span>
            </span>
          </label>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCandidate(null)} disabled={pending}>
              Vazgeç
            </Button>
            <Button onClick={applyRoot} disabled={pending}>
              Onayla
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}

/** Picker ortam değişkenleri yokken gösterilen kurulum adımları. */
function PickerSetup({ origin }: { origin: string | null }) {
  const referrers = [origin ? `${origin}/*` : null, "http://localhost:3000/*", "https://docs.google.com/*"].filter(Boolean).join(" , ");
  return (
    <details className="rounded-lg border border-dashed p-3 text-sm">
      <summary className="cursor-pointer font-medium">Kurulum adımları (Google Picker)</summary>
      <ol className="mt-2 list-inside list-decimal space-y-1 text-muted-foreground">
        <li>
          OAuth istemcisiyle <span className="text-foreground">aynı Google Cloud projesinde</span> &quot;Google Picker API&quot;yi etkinleştirin.
        </li>
        <li>
          Credentials → Create credentials → API key oluşturun. Application restrictions: <em>HTTP referrers</em> ve şu adresler:{" "}
          <code>{referrers}</code>. API restrictions: <em>Google Picker API</em> ve <em>Google Drive API</em>.
        </li>
        <li>
          Cloud console ana sayfasındaki <span className="text-foreground">Project number</span> değerini kopyalayın.
        </li>
        <li>
          Vercel&apos;de (Production + Preview + Development) <code>GOOGLE_PICKER_API_KEY</code> ve{" "}
          <code>GOOGLE_CLOUD_PROJECT_NUMBER</code> değişkenlerini (<em>NEXT_PUBLIC_ öneki olmadan</em>) ekleyip yeniden dağıtın. Anahtar
          sitenin JavaScript dosyalarına gömülmez; yalnızca giriş yapmış kullanıcıya, seçici açılırken verilir. Yerelde <code>.env</code> dosyasına
          yazıp uygulamayı yeniden başlatın.
        </li>
      </ol>
    </details>
  );
}
