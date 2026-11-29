import type { FlowParts } from "./types";

export const flowPartsEn: FlowParts = {
  defsync: {
    label: "On save, also apply to the app's drafts and profiles (sync)",
    hint: "DRAFT listings the app has sent or will send to Etsy, and all profiles, are updated with these values; old values in the Etsy draft are replaced on the next send. Listings imported from the shop and live listings are not touched.",
    applied: "Saved and synced: {listings} drafts, {profiles} profiles ({dirty} drafts will be updated on Etsy on the next send).",
  },
  droots: {
    "title": "Feature folders",
    "intro": "For every feature that has its own Drive folder you can choose a separate root folder. If you don't, the default subfolder under the main folder is used. No files are deleted.",
    "kinds": {
      "designs": "Designs (sections)",
      "profiles": "Profiles",
      "mockupLibrary": "Mockup templates",
      "backups": "Backups"
    },
    "designsHint": "Main folder: change it with \"Choose folder\" above",
    "default": "Default: {root} / {name}",
    "pick": "Choose folder",
    "pickTitle": "Choose a folder for {kind}",
    "useDefault": "Use default",
    "dialogTitle": "Change folder",
    "dialogBody": "{kind} will be saved to the \"{name}\" folder from now on.",
    "moveLabel": "Move existing files/folders into this folder",
    "moveHint": "For profiles each profile folder is moved, for mockup templates each file. Nothing is deleted; if unchecked, old items stay where they are.",
    "set": "Folder set: {name} ({moved} items moved)",
    "failed": "{count} items could not be moved; you can retry from Health and sync.",
    "reset": "Back to the default folder"
  },
};
