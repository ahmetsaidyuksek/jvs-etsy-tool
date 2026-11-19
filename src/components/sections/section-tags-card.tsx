"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Tags } from "lucide-react";
import { toast } from "sonner";
import { updateSectionTagsAction } from "@/app/(dashboard)/bolumler/actions";
import { TagInput } from "@/components/listings/tag-input";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { MAX_TAGS } from "@/lib/listing-types";
import { validateTag } from "@/lib/etsy/limits";

/** Bölümün etiket kütüphanesi: yeni taslak ilanlara (bölüm etiketleri önce) eklenir; mevcut ilanlar değişmez. */
export function SectionTagsCard({ sectionId, initial }: { sectionId: string; initial: string[] }) {
  const router = useRouter();
  const [tags, setTags] = useState<string[]>(initial);
  const [saved, setSaved] = useState<string[]>(initial);
  const [pending, startTransition] = useTransition();
  const dirty = JSON.stringify(tags) !== JSON.stringify(saved);

  function save() {
    startTransition(async () => {
      const res = await updateSectionTagsAction(sectionId, tags);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      setSaved(tags);
      toast.success("Bölüm etiketleri kaydedildi.");
      router.refresh();
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Tags className="size-4" /> Etiket kütüphanesi
        </CardTitle>
        <CardDescription>
          Bu bölümden oluşturulan yeni taslak ilanlara, profil etiketlerinden önce eklenir (en fazla {MAX_TAGS}). Mevcut ilanlar otomatik değişmez; ilan sayfasındaki
          &quot;Kütüphaneden etiket ekle&quot; veya Toplu Düzenle ile ekleyebilirsiniz.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <Label htmlFor="section-tags" className="sr-only">
          Bölüm etiketleri
        </Label>
        <TagInput id="section-tags" value={tags} onChange={setTags} max={MAX_TAGS} noun="etiket" validate={validateTag} />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" disabled={!dirty || pending} onClick={() => setTags(saved)}>
            Geri al
          </Button>
          <Button type="button" disabled={!dirty || pending} onClick={save}>
            {pending ? "Kaydediliyor..." : "Etiketleri kaydet"}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
