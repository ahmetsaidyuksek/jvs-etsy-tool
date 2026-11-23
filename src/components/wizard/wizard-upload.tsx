"use client";

import { UploadClient, type UploadSection } from "@/components/uploads/upload-client";
import { buildWizardHref } from "@/lib/wizard/state";

/** 1. adim: mevcut yukleme istemcisi; bitince yuklenen SKU'lar URL ile mockup adimina tasinir. */
export function WizardUpload({ sections, driveConnected }: { sections: UploadSection[]; driveConnected: boolean }) {
  return (
    <UploadClient
      sections={sections}
      driveConnected={driveConnected}
      continueHref={(sectionId, skuIds) => buildWizardHref({ step: "mockup", section: sectionId, skus: skuIds })}
    />
  );
}
