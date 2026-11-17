"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Check, Copy, PlugZap, Save } from "lucide-react";
import { SyncButton } from "@/components/designs/sync-button";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { saveDriveRootAction, testDriveAction } from "./actions";

type Props = {
  configured: boolean;
  email: string | null;
  rootId: string | null;
  rootName: string | null;
};

export function DriveCard({ configured, email, rootId, rootName }: Props) {
  const [input, setInput] = useState(rootId ? `https://drive.google.com/drive/folders/${rootId}` : "");
  const [copied, setCopied] = useState(false);
  const [pending, startTransition] = useTransition();

  async function copyEmail() {
    if (!email) return;
    try {
      await navigator.clipboard.writeText(email);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error("Kopyalanamadı. E-postayı elle seçip kopyalayın.");
    }
  }

  function save() {
    startTransition(async () => {
      const res = await saveDriveRootAction(input);
      if (res.ok) toast.success(`Kök klasör kaydedildi: ${res.data?.name}`);
      else toast.error(res.error);
    });
  }

  function test() {
    startTransition(async () => {
      const res = await testDriveAction();
      if (res.ok) toast.success(`Bağlantı başarılı. Klasör: ${res.data?.name}`);
      else toast.error(res.error);
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          Google Drive
          <Badge variant={configured ? "default" : "secondary"}>{configured ? "Yapılandırıldı" : "Yapılandırılmadı"}</Badge>
        </CardTitle>
        <CardDescription>
          Tasarımlarınız Drive&apos;daki kök klasörün alt klasörlerinden (nişler) okunur. Erişim salt okunurdur.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {!configured ? (
          <div className="space-y-2 rounded-lg border border-dashed p-4 text-sm">
            <p>Google Drive için aşağıdaki ortam değişkenlerini ayarlayıp uygulamayı yeniden başlatın:</p>
            <ul className="list-inside list-disc text-muted-foreground">
              <li>
                <code>GOOGLE_SERVICE_ACCOUNT_EMAIL</code> — servis hesabının <code>client_email</code> değeri
              </li>
              <li>
                <code>GOOGLE_PRIVATE_KEY</code> — JSON anahtardaki <code>private_key</code> (tırnak içinde, <code>\n</code> ile)
              </li>
            </ul>
            <p className="text-muted-foreground">Adım adım anlatım için README&apos;deki &quot;Google Drive&quot; bölümüne bakın.</p>
          </div>
        ) : (
          <>
            <div className="space-y-1.5">
              <Label>Servis hesabı e-postası</Label>
              <div className="flex gap-2">
                <Input readOnly value={email ?? ""} onFocus={(e) => e.currentTarget.select()} />
                <Button variant="outline" onClick={copyEmail} aria-label="E-postayı kopyala">
                  {copied ? <Check /> : <Copy />} {copied ? "Kopyalandı" : "Kopyala"}
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                Tasarım klasörünüzü bu e-posta ile &apos;Görüntüleyen&apos; olarak paylaşın.
              </p>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="drive-root">Kök klasör (bağlantı veya kimlik)</Label>
              <div className="flex flex-wrap gap-2">
                <Input
                  id="drive-root"
                  className="min-w-64 flex-1"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="https://drive.google.com/drive/folders/..."
                />
                <Button onClick={save} disabled={pending || !input.trim()}>
                  <Save /> Kaydet
                </Button>
              </div>
              {rootId && (
                <p className="text-xs text-muted-foreground">
                  Kayıtlı klasör: <span className="font-medium text-foreground">{rootName ?? rootId}</span>
                </p>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={test} disabled={pending || !rootId}>
                <PlugZap /> Bağlantıyı test et
              </Button>
              <SyncButton label="Nişleri ve tasarımları senkronize et" disabled={pending || !rootId} />
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
