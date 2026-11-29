import type { FlowParts } from "./types";

export const flowPartsEn: FlowParts = {
  defsync: {
    label: "On save, also apply to the app's drafts and profiles (sync)",
    hint: "DRAFT listings the app has sent or will send to Etsy, and all profiles, are updated with these values; old values in the Etsy draft are replaced on the next send. Listings imported from the shop and live listings are not touched.",
    applied: "Saved and synced: {listings} drafts, {profiles} profiles ({dirty} drafts will be updated on Etsy on the next send)."
  },
  droots: {
    title: "Feature folders",
    intro: "For every feature that has its own Drive folder you can choose a separate root folder. If you don't, the default subfolder under the main folder is used. No files are deleted.",
    kinds: {
      designs: "Designs (sections)",
      profiles: "Profiles",
      mockupLibrary: "Mockup templates",
      backups: "Backups"
    },
    designsHint: "Main folder: change it with \"Choose folder\" above",
    default: "Default: {root} / {name}",
    pick: "Choose folder",
    pickTitle: "Choose a folder for {kind}",
    useDefault: "Use default",
    dialogTitle: "Change folder",
    dialogBody: "{kind} will be saved to the \"{name}\" folder from now on.",
    moveLabel: "Move existing files/folders into this folder",
    moveHint: "For profiles each profile folder is moved, for mockup templates each file. Nothing is deleted; if unchecked, old items stay where they are.",
    set: "Folder set: {name} ({moved} items moved)",
    failed: "{count} items could not be moved; you can retry from Health and sync.",
    reset: "Back to the default folder"
  },
  notify: {
    title: "Notifications",
    description: "Setup steps and recent events",
    aria: "Notifications",
    ariaCount: "Notifications ({count} new or missing)",
    tabs: {
      notifications: "Notifications",
      setup: "Setup"
    },
    loading: "Loading…",
    empty: "No notifications yet. New orders, sync results and errors show up here.",
    readAll: "Mark all as read",
    clear: "Clear",
    optional: "(optional)",
    setupProgress: "{done}/{total} steps done",
    kinds: {
      sale: {
        title: "New order {total}",
        body: "{items} items · {title}"
      },
      listingsNew: {
        title: "{count} new listings from Etsy",
        body: "New listings were found in the shop and imported (read-only)."
      },
      listingsChanged: {
        title: "{count} listings changed on Etsy",
        body: "The changes were synced into the app."
      },
      listingsMissing: {
        title: "{count} listings not found on Etsy",
        body: "They may have been deleted or expired; check Health and sync."
      },
      pushFailed: {
        title: "Could not send to Etsy: {name}",
        body: "{error}"
      },
      syncIssues: {
        title: "Sync check: {issues} issues, {errors} errors",
        body: "Nightly check; you can fix them from Health and sync."
      },
      backupFailed: {
        title: "Drive backup failed",
        body: "{message}"
      },
      draftsSent: {
        title: "{count} drafts sent to Etsy",
        body: "From the Create listings flow; review them on Etsy before publishing."
      }
    },
    setup: {
      etsyConnected: {
        title: "Connect your Etsy shop",
        hint: "Settings → Etsy connection. Needed to read listings and send drafts."
      },
      driveConnected: {
        title: "Connect Google Drive",
        hint: "Designs, mockups and backups are kept in Drive."
      },
      driveRoot: {
        title: "Choose the Drive main folder",
        hint: "Root folder for designs (sections)."
      },
      pickerConfigured: {
        title: "Set up the Drive folder picker",
        hint: "Picker API key to choose folders from Drive."
      },
      cronSecret: {
        title: "Set CRON_SECRET for nightly jobs",
        hint: "Nightly sync check, order notifications and cleanup run with it."
      },
      shipping: {
        title: "Default shipping profile",
        hint: "Settings → Default listing settings."
      },
      returnPolicy: {
        title: "Default return policy",
        hint: "Settings → Default listing settings."
      },
      readiness: {
        title: "Default processing time",
        hint: "Settings → Default listing settings (processing profile)."
      },
      taxonomy: {
        title: "Default Etsy category",
        hint: "Settings → Default listing settings."
      },
      section: {
        title: "Create your first section",
        hint: "Designs are uploaded into sections (Drive folders)."
      },
      profile: {
        title: "At least one active profile",
        hint: "Profile = product, sizes, colors, price; listings are generated from profiles."
      },
      mockupTemplate: {
        title: "Upload a mockup template",
        hint: "A blank product photo per color; mockup generation uses them."
      },
      catalogColors: {
        title: "Add model colors in the Catalog",
        hint: "Add colors to the models you use; profile and template colors are prepared from there."
      }
    }
  },
  gen: {
    stepPick: "Pick designs",
    subtitle: "Sections of the designs you uploaded to Drive. Pick a section: designs without listings come preselected; then mockups are generated, titles and tags are found automatically, and drafts are sent to Etsy.",
    search: "Search sections",
    onlyUnlisted: "Only without listings ({count})",
    summary: "{sections} sections have designs · {unlisted} designs have no listing",
    uploadNew: "Upload new designs",
    driveMissing: "Google Drive is not connected; connect it in Settings for design previews and mockup generation.",
    noSections: "No sections yet. Start by uploading your first designs.",
    noMatch: "No sections match the search.",
    ready: "{count} designs",
    unlisted: "{count} unlisted",
    allListed: "All listed",
    emptySection: "No designs uploaded in this section; clicking opens the upload screen.",
    openUnlisted: "Opens with the designs without listings selected.",
    openAll: "All designs are listed; you can still list them with new profiles.",
    autoTitle: "Automatic title and tags",
    autoHint: "A search phrase is taken from the section name; the most used tags and title phrases in that niche on Etsy (Niche finder, read-only) and your tag library are combined. No AI is used; you can edit the result, and nothing changes until you save.",
    autoRunAll: "Find for all ({count})",
    autoRunSelected: "Find for selected ({count})",
    autoTagsOnly: "Only complete the tags",
    autoApplied: "Titles and tags suggested for {count} listings; review and save.",
    autoDone: "{count} listings filled ({etsy} with Etsy competitor data).",
    autoLibraryOnly: "Etsy search was not possible; only the section name and tag library were used.",
    autoFailed: "Could not find automatic titles/tags.",
    saveSend: "Save and send drafts to Etsy",
    uploadPageHint: "Upload your print files; they are grouped into SKUs and go straight to Google Drive. Mockups and listings are created on the Create listings screen."
  },
  ctlg: {
    title: "Catalog",
    subtitle: "You add the products you sell: first the main types (Clothing, DTF gang sheet, Jewelry…), inside them the brands, under the brands the models and each model's colors. Profiles and mockup template colors are prepared from here.",
    backToBrands: "{name} brands",
    noColors: "No colors",
    colorsNote: "You add the colors: typing a name picks the color code and shade automatically, and you can change them manually. Swatches are for display only.",
    filters: {
      brand: "Brand",
      all: "All",
      kind: "Type",
      audience: "For",
      search: "Search models"
    },
    cats: {
      newLabel: "New main type",
      newPlaceholder: "e.g. Clothing, DTF gang sheet, Jewelry",
      add: "Add main type",
      quick: "Quick add:",
      empty: "The catalog is empty. Add your first main type above (e.g. Clothing), then open it to add brands and models.",
      counts: "{brands} brands · {models} models",
      added: "Main type added: {name}",
      rename: "Rename {name}",
      delete: "Delete main type {name}",
      confirmDelete: "Delete the main type \"{name}\"? Its {brands} brands, {models} models and their colors are deleted too. Profiles linked to these models lose the model. This cannot be undone.",
      deleted: "Main type deleted: {name}",
      heading: "Main types"
    },
    brands: {
      newLabel: "New brand",
      newPlaceholder: "e.g. Comfort Colors, Gildan, Bella+Canvas",
      add: "Add brand",
      added: "Brand added: {name}",
      empty: "No brands in this main type yet. Add one above.",
      rename: "Rename {name}",
      delete: "Delete brand {name}",
      confirmDelete: "Delete the brand \"{name}\"? Its {models} models and their colors are deleted too. This cannot be undone.",
      deleted: "Brand deleted: {name}",
      renameShort: "Rename brand",
      deleteShort: "Delete brand"
    },
    model: {
      add: "Add model",
      empty: "No models in this brand.",
      addTitle: "New model for {brand}",
      editTitle: "Edit model",
      hint: "Only the name is required. Sizes become the Size variation when you create a profile; the size chart goes into listing descriptions with the {size_chart} code.",
      code: "Model code",
      name: "Model name",
      namePh: "e.g. Heavyweight Adult Tee",
      kind: "Type",
      kindPh: "e.g. Short sleeve tee",
      audience: "For",
      audiencePh: "e.g. Unisex",
      sizes: "Sizes / dimensions (comma separated)",
      sizesHint: "{count} sizes",
      chart: "Size chart (optional; one line each: size width length sleeve, inches)",
      chartHint: "{ok}/{total} lines read",
      care: "Care",
      notes: "Notes",
      create: "Add model",
      save: "Save",
      created: "Model added: {name}",
      updated: "Model updated",
      nameRequired: "Model name is required.",
      edit: "Edit",
      delete: "Delete model",
      confirmDelete: "Delete the model \"{name}\" and its {colors} colors? This cannot be undone.",
      deleted: "Model deleted",
      pickBrand: "Pick a brand above first."
    },
    err: {
      name: "Name must be 1-{max} characters.",
      exists: "\"{name}\" already exists.",
      notFound: "Record not found."
    },
    colors: {
      added: "{added} colors added, {skipped} already existed.",
      newLabel: "Color name",
      newPlaceholder: "e.g. Pepper or Black, White, Navy",
      addMany: "Add {count} colors",
      newHint: "Paste several colors separated by commas or lines to add them at once; the color code and shade are then picked automatically for each name.",
      copyLabel: "Copy colors from another model",
      copyRun: "Copy colors",
      deleted: "{count} colors deleted.",
      deleteSelected: "Delete selected",
      empty: "This model has no colors yet. Add some above.",
      toggleShade: "Toggle shade (light/dark)"
    },
    pickType: "Pick a main type on the left or add a new one",
    rename: "Rename",
    delete: "Delete",
    allBrands: "All brands"
  }
};
