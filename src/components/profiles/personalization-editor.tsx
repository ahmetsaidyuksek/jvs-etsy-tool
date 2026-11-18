"use client";

import { Info, Plus, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  DROPDOWN_OPTIONS_MAX,
  validateDropdownLabel,
  validateInstructions,
  validateQuestionText,
  validateTextCharLimit,
} from "@/lib/etsy/limits";
import {
  DROPDOWN_LABEL_MAX,
  INSTRUCTIONS_MAX,
  MAX_EXTRA_QUESTIONS,
  MAX_PERSONALIZATION_QUESTIONS,
  MAX_UPLOAD_FILES,
  PERSONALIZATION_QUESTION_TYPES,
  QUESTION_TEXT_MAX,
  QUESTION_TYPE_LABELS,
  TEXT_CHAR_LIMIT_MAX,
  UPLOAD_LABEL_MAX,
  emptyQuestion,
  type PersonalizationQuestion,
  type PersonalizationQuestionType,
} from "@/lib/personalization";
import { FieldError, SimpleSelect, num } from "./form-parts";

export type QuestionRow = PersonalizationQuestion & { key: string };

export type PersonalizationState = {
  enabled: boolean;
  required: boolean;
  instructions: string;
  charLimit: string;
  questions: QuestionRow[];
};

const TYPE_ITEMS = PERSONALIZATION_QUESTION_TYPES.map((t) => ({ value: t, label: QUESTION_TYPE_LABELS[t] }));
const isUpload = (t: PersonalizationQuestionType) => t === "unlabeled_upload" || t === "labeled_upload";

export function PersonalizationEditor({
  value,
  onChange,
  newKey,
  error,
}: {
  value: PersonalizationState;
  onChange: (next: PersonalizationState) => void;
  newKey: () => string;
  error?: string;
}) {
  const set = (patch: Partial<PersonalizationState>) => onChange({ ...value, ...patch });
  const setQuestion = (key: string, patch: Partial<QuestionRow>) =>
    set({ questions: value.questions.map((q) => (q.key === key ? { ...q, ...patch } : q)) });
  const hasUpload = value.questions.some((q) => isUpload(q.type));
  const mainInstructionsError = value.enabled ? validateInstructions(value.instructions) : null;
  const charLimitNum = num(value.charLimit);
  const charLimitError = value.enabled ? validateTextCharLimit(charLimitNum == null || Number.isNaN(charLimitNum) ? null : charLimitNum) : null;

  function changeType(q: QuestionRow, type: PersonalizationQuestionType) {
    // Tip degisince tipe ozgu alanlar sifirlanir; soru metni ve zorunluluk korunur.
    const fresh = emptyQuestion(type);
    setQuestion(q.key, {
      type,
      maxChars: fresh.maxChars,
      maxFiles: fresh.maxFiles,
      options: fresh.options,
      instructions: type === "dropdown" ? "" : q.instructions,
    });
  }

  function setOption(q: QuestionRow, idx: number, label: string) {
    const options = q.options.map((o, i) => (i === idx ? label : o));
    setQuestion(q.key, { options, maxFiles: q.type === "labeled_upload" ? options.length : q.maxFiles });
  }
  function addOption(q: QuestionRow) {
    const options = [...q.options, ""];
    setQuestion(q.key, { options, maxFiles: q.type === "labeled_upload" ? options.length : q.maxFiles });
  }
  function removeOption(q: QuestionRow, idx: number) {
    const options = q.options.filter((_, i) => i !== idx);
    setQuestion(q.key, { options, maxFiles: q.type === "labeled_upload" ? options.length : q.maxFiles });
  }

  return (
    <div className="space-y-5">
      <label className="flex items-center gap-2 text-sm font-medium">
        <Switch checked={value.enabled} onCheckedChange={(c) => set({ enabled: c })} />
        Kişiselleştirme açık
      </label>

      <p className="flex items-start gap-2 rounded-lg bg-muted/60 p-3 text-sm text-muted-foreground">
        <Info className="mt-0.5 size-4 shrink-0" />
        <span>
          Birden çok tasarımlı SKU&apos;lar için taslak oluşturulurken alıcının tasarımı seçeceği zorunlu bir{" "}
          <strong>&quot;Design&quot;</strong> açılır listesi (Design 1…N) otomatik eklenir; kişiselleştirme kapalı olsa
          bile. Etsy ilan başına en fazla {MAX_PERSONALIZATION_QUESTIONS} soruya izin verir: ana metin kutusu + en fazla{" "}
          {MAX_EXTRA_QUESTIONS} ek soru + tasarım listesi.
        </span>
      </p>

      {value.enabled && (
        <>
          <div className="space-y-4 rounded-xl border p-4">
            <p className="text-sm font-medium">Ana metin kutusu</p>
            <label className="flex items-center gap-2 text-sm">
              <Switch checked={value.required} onCheckedChange={(c) => set({ required: c })} />
              Zorunlu
            </label>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="persInstructions">Alıcı yönergesi</Label>
                <span className={`text-xs tabular-nums ${value.instructions.length > INSTRUCTIONS_MAX ? "text-destructive" : "text-muted-foreground"}`}>
                  {value.instructions.length}/{INSTRUCTIONS_MAX}
                </span>
              </div>
              <Textarea
                id="persInstructions"
                className="min-h-16"
                maxLength={INSTRUCTIONS_MAX}
                placeholder="Örn. Please enter the name exactly as it should be printed."
                value={value.instructions}
                aria-invalid={mainInstructionsError ? true : undefined}
                onChange={(e) => set({ instructions: e.target.value })}
              />
              <FieldError message={mainInstructionsError ?? undefined} />
              <p className="text-xs text-muted-foreground">Bir harf veya rakamla başlamalı; en fazla bir kelime 3+ büyük harfle başlayabilir.</p>
            </div>
            <div className="space-y-1.5 md:max-w-xs">
              <Label htmlFor="persCharLimit">Karakter sınırı (1–{TEXT_CHAR_LIMIT_MAX})</Label>
              <Input
                id="persCharLimit"
                inputMode="numeric"
                value={value.charLimit}
                aria-invalid={charLimitError ? true : undefined}
                onChange={(e) => set({ charLimit: e.target.value })}
              />
              <FieldError message={charLimitError ?? undefined} />
            </div>
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium">
                Ek sorular{" "}
                <span className="font-normal text-muted-foreground tabular-nums">
                  ({value.questions.length}/{MAX_EXTRA_QUESTIONS})
                </span>
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={value.questions.length >= MAX_EXTRA_QUESTIONS}
                onClick={() => set({ questions: [...value.questions, { ...emptyQuestion("text_input"), key: newKey() }] })}
              >
                <Plus /> Soru ekle
              </Button>
            </div>

            {value.questions.map((q, i) => {
              const textError = validateQuestionText(q.text);
              const insError = q.type !== "dropdown" ? validateInstructions(q.instructions) : null;
              const maxCharsError = q.type === "text_input" ? validateTextCharLimit(q.maxChars) : null;
              const optionErrors = q.options.map((o) => (o.trim() ? (q.type === "dropdown" ? validateDropdownLabel(o) : null) : "Seçenek boş olamaz"));
              const optionsError =
                q.type === "dropdown"
                  ? q.options.length > DROPDOWN_OPTIONS_MAX
                    ? `Açılır listede en fazla ${DROPDOWN_OPTIONS_MAX} seçenek olabilir (şu an ${q.options.length})`
                    : q.options.length < 1
                      ? "Açılır listede en az 1 seçenek olmalı"
                      : new Set(q.options.map((o) => o.trim().toLowerCase())).size !== q.options.length
                        ? "Seçenekler benzersiz olmalı"
                        : null
                  : q.type === "labeled_upload" && new Set(q.options.map((o) => o.trim().toLowerCase())).size !== q.options.length
                    ? "Etiketler benzersiz olmalı"
                    : null;
              return (
              <div key={q.key} className="space-y-3 rounded-xl border p-4">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-medium">Soru {i + 1}</p>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Soruyu kaldır"
                    onClick={() => set({ questions: value.questions.filter((x) => x.key !== q.key) })}
                  >
                    <Trash2 />
                  </Button>
                </div>
                <div className="grid gap-3 md:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label>Tip</Label>
                    <SimpleSelect
                      value={q.type}
                      onChange={(v) => changeType(q, v as PersonalizationQuestionType)}
                      items={TYPE_ITEMS.map((t) => ({
                        ...t,
                        // Etsy: ilanda en fazla bir yukleme sorusu
                        label:
                          isUpload(t.value as PersonalizationQuestionType) && hasUpload && !isUpload(q.type)
                            ? `${t.label} (zaten var)`
                            : t.label,
                      }))}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <Label htmlFor={`q-${q.key}-text`}>Soru metni</Label>
                      <span className={`text-xs tabular-nums ${q.text.length > QUESTION_TEXT_MAX ? "text-destructive" : "text-muted-foreground"}`}>
                        {q.text.length}/{QUESTION_TEXT_MAX}
                      </span>
                    </div>
                    <Input
                      id={`q-${q.key}-text`}
                      maxLength={QUESTION_TEXT_MAX}
                      value={q.text}
                      placeholder="Örn. Font"
                      aria-invalid={textError ? true : undefined}
                      onChange={(e) => setQuestion(q.key, { text: e.target.value })}
                    />
                    <FieldError message={textError ?? undefined} />
                  </div>
                </div>

                <label className="flex items-center gap-2 text-sm">
                  <Switch checked={q.required} onCheckedChange={(c) => setQuestion(q.key, { required: c })} />
                  Zorunlu
                </label>

                {q.type !== "dropdown" && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <Label htmlFor={`q-${q.key}-ins`}>Yönerge (isteğe bağlı)</Label>
                      <span className={`text-xs tabular-nums ${q.instructions.length > INSTRUCTIONS_MAX ? "text-destructive" : "text-muted-foreground"}`}>
                        {q.instructions.length}/{INSTRUCTIONS_MAX}
                      </span>
                    </div>
                    <Input
                      id={`q-${q.key}-ins`}
                      maxLength={INSTRUCTIONS_MAX}
                      value={q.instructions}
                      aria-invalid={insError ? true : undefined}
                      onChange={(e) => setQuestion(q.key, { instructions: e.target.value })}
                    />
                    <FieldError message={insError ?? undefined} />
                  </div>
                )}

                {q.type === "text_input" && (
                  <div className="space-y-1.5 md:max-w-xs">
                    <Label htmlFor={`q-${q.key}-max`}>Karakter sınırı (1–{TEXT_CHAR_LIMIT_MAX})</Label>
                    <Input
                      id={`q-${q.key}-max`}
                      inputMode="numeric"
                      value={q.maxChars == null ? "" : String(q.maxChars)}
                      aria-invalid={maxCharsError ? true : undefined}
                      onChange={(e) => {
                        const n = num(e.target.value);
                        setQuestion(q.key, { maxChars: n == null || Number.isNaN(n) ? null : Math.trunc(n) });
                      }}
                    />
                    <FieldError message={maxCharsError ?? undefined} />
                  </div>
                )}

                {q.type === "unlabeled_upload" && (
                  <div className="space-y-1.5 md:max-w-xs">
                    <Label htmlFor={`q-${q.key}-files`}>En fazla dosya (1–{MAX_UPLOAD_FILES})</Label>
                    <Input
                      id={`q-${q.key}-files`}
                      inputMode="numeric"
                      value={q.maxFiles == null ? "" : String(q.maxFiles)}
                      onChange={(e) => {
                        const n = num(e.target.value);
                        setQuestion(q.key, { maxFiles: n == null || Number.isNaN(n) ? null : Math.trunc(n) });
                      }}
                    />
                  </div>
                )}

                {(q.type === "dropdown" || q.type === "labeled_upload") && (
                  <div className="space-y-2">
                    <Label>
                      {q.type === "dropdown"
                        ? `Seçenekler (etiket en fazla ${DROPDOWN_LABEL_MAX} karakter)`
                        : `Dosya etiketleri (en fazla ${UPLOAD_LABEL_MAX} karakter; dosya sayısı = etiket sayısı)`}
                    </Label>
                    {q.options.map((o, oi) => (
                      <div key={oi} className="flex gap-2">
                        <Input
                          aria-label={`Seçenek ${oi + 1}`}
                          maxLength={q.type === "dropdown" ? DROPDOWN_LABEL_MAX : UPLOAD_LABEL_MAX}
                          value={o}
                          aria-invalid={optionErrors[oi] ? true : undefined}
                          onChange={(e) => setOption(q, oi, e.target.value)}
                        />
                        <span className="w-12 shrink-0 self-center text-right text-xs tabular-nums text-muted-foreground">
                          {o.length}/{q.type === "dropdown" ? DROPDOWN_LABEL_MAX : UPLOAD_LABEL_MAX}
                        </span>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          aria-label="Seçeneği kaldır"
                          disabled={q.type === "dropdown" ? q.options.length <= 1 : q.options.length <= 2}
                          onClick={() => removeOption(q, oi)}
                        >
                          <X />
                        </Button>
                      </div>
                    ))}
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={q.type === "labeled_upload" ? q.options.length >= MAX_UPLOAD_FILES : q.options.length >= DROPDOWN_OPTIONS_MAX}
                      onClick={() => addOption(q)}
                    >
                      <Plus /> Seçenek ekle
                    </Button>
                    {q.type === "dropdown" && (
                      <span className="ml-2 text-xs tabular-nums text-muted-foreground">
                        {q.options.length}/{DROPDOWN_OPTIONS_MAX}
                      </span>
                    )}
                    <FieldError message={optionErrors.find((x) => x != null) ?? optionsError ?? undefined} />
                  </div>
                )}
              </div>
              );
            })}
            <p className="text-xs text-muted-foreground">
              Etsy API tipleri: metin kutusu, açılır liste, dosya yükleme ve etiketli dosya yükleme. Etsy ilanda en fazla
              bir yükleme sorusuna izin verir. Not: Etsy dokümanı çoklu soru/yeni tiplerin hesaplara kademeli açıldığını
              belirtir; sorular burada saklanır ve Etsy yazma kilidi açıldığında gönderilir.
            </p>
          </div>
        </>
      )}
      <FieldError message={error} />
    </div>
  );
}
