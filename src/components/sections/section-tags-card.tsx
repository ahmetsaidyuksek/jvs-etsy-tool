"use client";

import { useTrackedTransition as useTransition } from "@/lib/ux/pending";

import { useRouter } from "@/lib/ux/router";
import { useState } from "react";
import { Tags } from "lucide-react";
import { toast } from "sonner";
import { updateSectionTagsAction } from "@/app/(dashboard)/sections/actions";
import { TagInput } from "@/components/listings/tag-input";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { useT } from "@/lib/i18n/client";
import { MAX_TAGS } from "@/lib/listing-types";
import { validateTag } from "@/lib/etsy/limits";

/** Bölümün etiket kütüphanesi: yeni taslak ilanlara (bölüm etiketleri önce) eklenir; mevcut ilanlar değişmez. */
export function SectionTagsCard({ sectionId, initial }: { sectionId: string; initial: string[] }) {
  const router = useRouter();
  const t = useT();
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
      toast.success(t("sections.tags.saved"));
      router.refresh();
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Tags className="size-4" /> {t("sections.tags.title")}
        </CardTitle>
        <CardDescription>
          {t("sections.tags.description", { max: MAX_TAGS })}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <Label htmlFor="section-tags" className="sr-only">
          {t("sections.tags.label")}
        </Label>
        <TagInput id="section-tags" value={tags} onChange={setTags} max={MAX_TAGS} noun={t("sections.tags.noun")} validate={validateTag} />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" disabled={!dirty || pending} onClick={() => setTags(saved)}>
            {t("sections.tags.undo")}
          </Button>
          <Button type="button" busy={pending} disabled={!dirty || pending} onClick={save}>
            {pending ? t("sections.tags.saving") : t("sections.tags.save")}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
