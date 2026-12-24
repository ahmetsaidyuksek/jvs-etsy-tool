"use client";

import { UploadClient, type UploadSection } from "@/components/uploads/upload-client";
import { buildWizardHref } from "@/lib/wizard/state";

/** 1. adim: mevcut yukleme istemcisi; bitince yuklenen SKU'lar URL ile mockup adimina tasinir. */
export function WizardUpload({ sections, driveConnected, initialSectionId }: { sections: UploadSection[]; driveConnected: boolean; initialSectionId?:string }) {
  return (
    <UploadClient
      sections={sections}
      driveConnected={driveConnected}
      initialSectionId={initialSectionId}
      continueHref={(sectionId, skuIds) => buildWizardHref({ step: "mockup", section: sectionId, skus: skuIds })}
    />
  );
}
