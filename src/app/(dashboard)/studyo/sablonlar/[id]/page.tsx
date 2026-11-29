import { Suspense } from "react";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { TemplateEditor } from "@/components/studio/template-editor";
import { Skeleton } from "@/components/ui/skeleton";
import { requireSession } from "@/lib/auth";
import { listSections } from "@/lib/repositories/sections";
import { getTemplate, listFonts, promptsWithImages } from "@/lib/studio/templates";

export const maxDuration = 120;

async function Content({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  await requireSession();
  const { id } = await params;
  const [template, fonts, sections, prompts] = await Promise.all([getTemplate(id), listFonts(), listSections(), promptsWithImages()]);
  if (!template) notFound();
  return (
    <TemplateEditor
      key={template.updatedAt}
      template={template}
      fonts={fonts}
      sections={sections.filter((s) => s.isActive).map((s) => ({ id: s.id, name: s.name, code: s.code }))}
      prompts={prompts.filter((p) => p.id !== template.promptId).map((p) => ({ id: p.id, title: p.title }))}
    />
  );
}

export default function TemplateEditorPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <div className="mx-auto w-full max-w-[1800px] space-y-6">
      <Suspense fallback={<Skeleton className="h-[600px] w-full" />}>
        <Content params={params} />
      </Suspense>
    </div>
  );
}
