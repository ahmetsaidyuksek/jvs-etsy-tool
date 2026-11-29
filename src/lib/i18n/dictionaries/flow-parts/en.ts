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
  ctlg: {
    "title": "Catalog",
    "subtitle": "The blank products you sell or will sell: category → brand → model. See each model's sizes and add its colors yourself; from here you prepare mockup template colors and new profiles.",
    "categoriesAria": "Catalog categories",
    "cat": {
      "clothing": "Clothing",
      "gangSheet": "DTF gang sheet",
      "jewelry": "Jewelry",
      "yardSign": "Yard sign",
      "ornament": "Ornament",
      "drinkware": "Mugs and drinkware",
      "bag": "Bags",
      "wallArt": "Wall art",
      "hat": "Hats",
      "doormat": "Doormats"
    },
    "jewelryEmptyTitle": "The jewelry category is empty for now",
    "jewelryEmpty": "We will add jewelry products together, step by step.",
    "emptyTitle": "No models in this category",
    "empty": "Just tell me to add models.",
    "filters": {
      "brand": "Brand",
      "all": "All",
      "kind": "Type",
      "colorBlast": "Color Blast",
      "audience": "For",
      "search": "Search models (e.g. 1717, hoodie, baby tee)"
    },
    "genericBrand": "Generic",
    "kind": {
      "tee": "Short sleeve tee",
      "longSleeve": "Long sleeve tee",
      "pocketTee": "Pocket tee",
      "tank": "Tank",
      "vneck": "V-neck",
      "babyTee": "Baby tee",
      "crop": "Crop",
      "raglan": "Raglan",
      "polo": "Polo",
      "crewneck": "Sweatshirt",
      "hoodie": "Hoodie",
      "zipHoodie": "Zip hoodie / jacket",
      "quarterZip": "Quarter zip",
      "sweatpants": "Sweatpants",
      "sweatShorts": "Sweat shorts",
      "shorts": "Shorts",
      "onesie": "Onesie",
      "gangSheet": "Gang sheet",
      "yardSign": "Yard sign",
      "ornament": "Ornament",
      "mug": "Mug",
      "tumbler": "Tumbler",
      "glass": "Glass can",
      "tote": "Tote bag",
      "otherBag": "Bag",
      "canvas": "Canvas",
      "poster": "Poster",
      "framedPoster": "Framed poster",
      "cap": "Cap",
      "trucker": "Trucker hat",
      "beanie": "Beanie",
      "doormat": "Doormat"
    },
    "aud": {
      "adult": "Adult",
      "unisex": "Unisex",
      "women": "Women",
      "men": "Men",
      "kids": "Kids",
      "boy": "Boy",
      "girl": "Girl",
      "baby": "Baby"
    },
    "audience": {
      "unisex": "Adult unisex",
      "women": "Women",
      "men": "Men",
      "youth": "Youth",
      "toddler": "Toddler",
      "baby": "Baby"
    },
    "count": "{count} models",
    "noMatch": "No models match these filters.",
    "noColors": "No colors",
    "sizesTypical": "(typical range; check the brand page)",
    "colorsNote": "You add the colors: typing a name picks the color code and shade automatically, and you can change them manually. Swatches are for display only.",
    "colors": {
      "added": "{added} colors added, {skipped} already existed.",
      "newLabel": "Color name",
      "newPlaceholder": "e.g. Pepper or Black, White, Navy",
      "addMany": "Add {count} colors",
      "newHint": "Paste several colors separated by commas or lines to add them at once; the color code and shade are then picked automatically for each name.",
      "copyLabel": "Copy colors from another model",
      "copyRun": "Copy colors",
      "deleted": "{count} colors deleted.",
      "deleteSelected": "Delete selected",
      "empty": "This model has no colors yet. Add some above.",
      "toggleShade": "Toggle shade (light/dark)"
    }
  },
  notify: {
    "title": "Notifications",
    "description": "Setup steps and recent events",
    "aria": "Notifications",
    "ariaCount": "Notifications ({count} new or missing)",
    "tabs": {
      "notifications": "Notifications",
      "setup": "Setup"
    },
    "loading": "Loading…",
    "empty": "No notifications yet. New orders, sync results and errors show up here.",
    "readAll": "Mark all as read",
    "clear": "Clear",
    "optional": "(optional)",
    "setupProgress": "{done}/{total} steps done",
    "kinds": {
      "sale": {
        "title": "New order {total}",
        "body": "{items} items · {title}"
      },
      "listingsNew": {
        "title": "{count} new listings from Etsy",
        "body": "New listings were found in the shop and imported (read-only)."
      },
      "listingsChanged": {
        "title": "{count} listings changed on Etsy",
        "body": "The changes were synced into the app."
      },
      "listingsMissing": {
        "title": "{count} listings not found on Etsy",
        "body": "They may have been deleted or expired; check Health and sync."
      },
      "pushFailed": {
        "title": "Could not send to Etsy: {name}",
        "body": "{error}"
      },
      "syncIssues": {
        "title": "Sync check: {issues} issues, {errors} errors",
        "body": "Nightly check; you can fix them from Health and sync."
      },
      "backupFailed": {
        "title": "Drive backup failed",
        "body": "{message}"
      },
      "draftsSent": {
        "title": "{count} drafts sent to Etsy",
        "body": "From the Create listings flow; review them on Etsy before publishing."
      }
    },
    "setup": {
      "etsyConnected": {
        "title": "Connect your Etsy shop",
        "hint": "Settings → Etsy connection. Needed to read listings and send drafts."
      },
      "driveConnected": {
        "title": "Connect Google Drive",
        "hint": "Designs, mockups and backups are kept in Drive."
      },
      "driveRoot": {
        "title": "Choose the Drive main folder",
        "hint": "Root folder for designs (sections)."
      },
      "pickerConfigured": {
        "title": "Set up the Drive folder picker",
        "hint": "Picker API key to choose folders from Drive."
      },
      "cronSecret": {
        "title": "Set CRON_SECRET for nightly jobs",
        "hint": "Nightly sync check, order notifications and cleanup run with it."
      },
      "shipping": {
        "title": "Default shipping profile",
        "hint": "Settings → Default listing settings."
      },
      "returnPolicy": {
        "title": "Default return policy",
        "hint": "Settings → Default listing settings."
      },
      "readiness": {
        "title": "Default processing time",
        "hint": "Settings → Default listing settings (processing profile)."
      },
      "taxonomy": {
        "title": "Default Etsy category",
        "hint": "Settings → Default listing settings."
      },
      "section": {
        "title": "Create your first section",
        "hint": "Designs are uploaded into sections (Drive folders)."
      },
      "profile": {
        "title": "At least one active profile",
        "hint": "Profile = product, sizes, colors, price; listings are generated from profiles."
      },
      "mockupTemplate": {
        "title": "Upload a mockup template",
        "hint": "A blank product photo per color; mockup generation uses them."
      },
      "catalogColors": {
        "title": "Add model colors in the Catalog",
        "hint": "Add colors to the models you use; profile and template colors are prepared from there."
      }
    }
  },
  gen: {
    "stepPick": "Pick designs",
    "subtitle": "Sections of the designs you uploaded to Drive. Pick a section: designs without listings come preselected; then mockups are generated, titles and tags are found automatically, and drafts are sent to Etsy.",
    "search": "Search sections",
    "onlyUnlisted": "Only without listings ({count})",
    "summary": "{sections} sections have designs · {unlisted} designs have no listing",
    "uploadNew": "Upload new designs",
    "driveMissing": "Google Drive is not connected; connect it in Settings for design previews and mockup generation.",
    "noSections": "No sections yet. Start by uploading your first designs.",
    "noMatch": "No sections match the search.",
    "ready": "{count} designs",
    "unlisted": "{count} unlisted",
    "allListed": "All listed",
    "emptySection": "No designs uploaded in this section; clicking opens the upload screen.",
    "openUnlisted": "Opens with the designs without listings selected.",
    "openAll": "All designs are listed; you can still list them with new profiles.",
    "autoTitle": "Automatic title and tags",
    "autoHint": "A search phrase is taken from the section name; the most used tags and title phrases in that niche on Etsy (Niche finder, read-only) and your tag library are combined. No AI is used; you can edit the result, and nothing changes until you save.",
    "autoRunAll": "Find for all ({count})",
    "autoRunSelected": "Find for selected ({count})",
    "autoTagsOnly": "Only complete the tags",
    "autoApplied": "Titles and tags suggested for {count} listings; review and save.",
    "autoDone": "{count} listings filled ({etsy} with Etsy competitor data).",
    "autoLibraryOnly": "Etsy search was not possible; only the section name and tag library were used.",
    "autoFailed": "Could not find automatic titles/tags.",
    "saveSend": "Save and send drafts to Etsy"
  },
};
