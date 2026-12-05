import type { FlowParts } from "./types";

export const flowPartsEn: FlowParts = {
  defsync: {
    label: "On save, also apply to the app's drafts and profiles (sync)",
    hint: "DRAFT listings the app has sent or will send to Etsy, and all profiles, are updated with these values; old values in the Etsy draft are replaced on the next send. Listings imported from the shop and live listings are not touched.",
    applied: "Saved and synced: {listings} drafts, {profiles} profiles ({dirty} drafts will be updated on Etsy on the next send)."
  },
  droots: {
    title: "Feature folders",
    intro: "Each catalog category (e.g. Apparel) gets its own folder under the main folder; profiles, mockup templates, catalog images and designs are saved under their category. Backups and the design studio stay in the main folder. You can pick another folder per feature.",
    kinds: {
      designs: "Designs (sections)",
      profiles: "Profiles",
      mockupLibrary: "Mockup templates",
      backups: "Backups",
      studio: "Design studio",
      catalog: "Catalog images"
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
    reset: "Back to the default folder",
    categoryPh: "‹Category›",
    sectionPh: "‹Section›"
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
    subtitle: "Pick a section and create listings from designs.",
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
    emptySection: "No designs · click to upload",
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
    subtitle: "What you sell: type, brand, model.",
    noColors: "No colors",
    filters: {
      search: "Search models"
    },
    cats: {
      newLabel: "New main type",
      newPlaceholder: "e.g. Clothing, DTF gang sheet, Jewelry",
      add: "Add main type",
      empty: "The catalog is empty. Add your first main type above (e.g. Clothing), then open it to add brands and models.",
      counts: "{brands} brands · {models} models",
      added: "Main type added: {name}",
      rename: "Rename {name}",
      delete: "Delete main type {name}",
      confirmDelete: "Delete main type \"{name}\"? Its {brands} brands and {models} models are deleted too (the shared color list does not change). Profiles linked to these models lose their model link. This cannot be undone.",
      deleted: "Main type deleted: {name}"
    },
    brands: {
      newLabel: "New brand",
      newPlaceholder: "e.g. Comfort Colors, Gildan, Bella+Canvas",
      add: "Add brand",
      added: "Brand added: {name}",
      empty: "No brands in this main type yet. Add one above.",
      rename: "Rename {name}",
      delete: "Delete brand {name}",
      confirmDelete: "Delete brand \"{name}\"? Its {models} models are deleted too (the shared color list does not change). This cannot be undone.",
      deleted: "Brand deleted: {name}",
      counts: "{models} models"
    },
    model: {
      add: "Add model",
      empty: "No models in this brand.",
      addTitle: "New model for {brand}",
      editTitle: "Edit model",
      hint: "Only the name is required. Add sizes to the table one by one (or use presets); the size chart and costs open once sizes exist. Colors are picked from the shared list.",
      code: "Model code",
      name: "Model name",
      namePh: "e.g. Heavyweight Adult Tee",
      kind: "Type",
      kindPh: "e.g. Short sleeve tee",
      audience: "Gender",
      audiencePh: "e.g. Women",
      sizes: "Sizes / dimensions",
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
      confirmDelete: "Delete model \"{name}\"? Its {colors} color picks are removed too (the colors stay in the shared list). This cannot be undone.",
      deleted: "Model deleted",
      printPlaces: "Print places",
      mockupViews: "Mockup views",
      removeChip: "Remove {name}",
      chipAdd: "Add (Enter)",
      ageGroup: "Age group",
      genderHint: "Unisex models have both checked; a women's model only Female.",
      placesHint: "By garment type: shoulders on short sleeves, sleeve inner/outer on long sleeves, only chest/back/pocket on shorts.",
      angleLabel: "Angle / position",
      pickModelFirst: "Pick the product model first"
    },
    err: {
      name: "Name must be 1-{max} characters.",
      exists: "\"{name}\" already exists.",
      notFound: "Record not found."
    },
    colors: {
      tooMany: "A model can have at most {max} colors."
    },
    rename: "Rename",
    delete: "Delete",
    colorsCard: {
      title: "Colors",
      open: "Open the color list",
      subtitle: "The single color list for the whole app.",
      mockupNote: "Colors come from the shared list; to add or edit a color:",
      mockupNoColors: "To upload mockups, first add colors to the shared list:"
    },
    pick: {
      count: "{on} / {total} selected",
      hint: "Click a color to add it to or remove it from the model; it saves right away. New colors are not created here; to add one to the shared list:",
      showAll: "All",
      showOn: "In model",
      showOff: "Not in model",
      addVisible: "Add shown ({count})",
      removeVisible: "Remove shown ({count})",
      noShared: "The shared color list is empty. Add colors under Colors first, then pick them here.",
      profileHint: "Creates an inactive profile with the model's sizes (Size) and its {count} selected colors (Color). Nothing is sent to Etsy.",
      mockupTitle: "Mockup status",
      mockupAll: "Every color of this model has a blank mockup.",
      mockupMissing: "{count} of {total} colors have no blank mockup yet:",
      noneOnModel: "This model has no colors yet. Add them via Edit."
    },
    sizes: {
      addPh: "Add size (Enter)",
      add: "Add size",
      left: "Move {size} left",
      right: "Move {size} right",
      remove: "Remove {size}",
      presets: "Presets:",
      preset: {
        adult: "Adult XS–5XL",
        youth: "Youth YXS–YXL",
        toddler: "Toddler 2T–5T",
        baby: "Baby NB–24M"
      },
      clear: "Remove all"
    },
    chart: {
      title: "Size chart and cost",
      hint: "Sizes with width and length go into the chart (empty sleeve = 0). Stored in inches.",
      cost: "Cost",
      fillCost: "Apply first cost to empty ones",
      builder: "Build chart",
      builderHint: "Drawn as a PNG from the model's data (2000 px wide, in your browser, free). Texts are English for Etsy buyers; you can change all of them. Style settings are saved in this browser so every model looks the same.",
      kinds: {
        size: "Size chart",
        color: "Color chart",
        care: "Care",
        order: "How to order",
        details: "Product details"
      },
      titleLabel: "Title (also the image name)",
      titleHint: "{store_name} = shop name (Style → Shop name, else your Etsy shop), {chart_type} = chart type (Size, Color…). The file name comes from this title too.",
      subtitle: "Subtitle",
      theme: "Theme",
      themes: {
        light: "Light",
        dark: "Dark",
        warm: "Warm"
      },
      accent: "Accent",
      unit: "Unit",
      units: {
        both: "Inches and cm",
        in: "Inches",
        cm: "cm"
      },
      sleeve: "Show sleeve length",
      order: "Color order",
      lines: "Items (one per line)",
      footer: "Footer note",
      addToModel: "Add to model",
      noSizes: "The model has no size chart; enter the measurements under Edit first.",
      noColors: "The model has no colors; pick colors above first.",
      st: {
        title: "Style",
        hint: "Shared by all charts and models; remembered in this browser.",
        reset: "Reset to default",
        tabs: {
          font: "Text",
          color: "Color",
          brand: "Brand",
          layout: "Layout"
        },
        titleFont: "Title font",
        bodyFont: "Body font",
        titleSize: "Title size",
        bodySize: "Body size",
        bold: "Bold text",
        palettes: {
          light: "Light",
          dark: "Dark",
          warm: "Warm",
          sage: "Sage",
          navy: "Navy",
          blush: "Blush",
          mono: "Black & white"
        },
        c: {
          bg: "Background",
          text: "Text",
          muted: "Muted text",
          headBg: "Header row",
          headText: "Header row text",
          row: "Row fill",
          line: "Lines",
          accent: "Accent"
        },
        bgImage: "Background image",
        bgOverlay: "Color overlay on image",
        radius: "Corner radius",
        border: "Frame",
        logo: "Logo",
        shopName: "Shop name",
        slogan: "Slogan (bottom)",
        logoPos: "Logo / shop name position",
        pos: {
          top: "Top",
          bottom: "Bottom"
        },
        watermark: "Add shop name as watermark",
        ratio: "Aspect ratio",
        swatch: "Color swatch shape",
        shape: {
          square: "Square",
          circle: "Circle",
          tee: "T-shirt"
        },
        columns: "Columns",
        columnsHint: "For color and care charts; 0 = automatic.",
        auto: "Auto",
        diagram: "Measurement arrows on a t-shirt drawing",
        pick: "Choose",
        clear: "Remove",
        badImage: "Could not read the image."
      },
      perPage: "Colors per chart",
      allOnOne: "All on one chart",
      pagesInfo: "{colors} colors → {pages} charts",
      addedPages: "{name}: {count} charts added.",
      sizesLabel: "Sizes",
      sizesAll: "All",
      sizesNone: "None",
      sizesColorHint: "Checked sizes are written under the color chart in a \"Sizes:\" line.",
      sizesSizeHint: "Checked sizes are shown in the size table.",
      open: "Create chart",
      modelPick: "Model",
      design: "Design image (on each color)",
      designSize: "Design size",
      designHint: "Buyers see how the design looks on every color. A transparent PNG works best; the tee shape is picked automatically.",
      mockupHint: "Put every design made with this profile onto each color automatically: the chart is added to the blank mockup library without a design, gets a print box on every color and is linked to this profile.",
      mockupSave: "Save as blank mockup ({count} pages)",
      mockupSaved: "{count} color charts were added as blank mockups and linked to the profile.",
      mockupTooMany: "A mockup can have at most {max} boxes: choose {max} or fewer colors per page.",
      sizePerModel: "The size chart is per model; the other charts combine every model in the profile."
    },
    order: {
      alpha: "A–Z",
      darkFirst: "Dark first",
      lightFirst: "Light first",
      list: "List order"
    },
    tax: {
      title: "Etsy category",
      none: "Not selected",
      fromType: "from main type",
      change: "Change",
      useDefault: "Use the main type default",
      clear: "Clear",
      loading: "Loading Etsy categories…",
      typeDefault: "Default Etsy category",
      typeHint: "Used by models of this main type that don't pick their own (e.g. Apparel → T-shirts)."
    },
    costs: {
      title: "Cost per size",
      hint: "Purchase price of the blank (USD). Print, packaging and shipping are under Settings → Etsy fees → General product costs.",
      saved: "Costs saved."
    },
    matrix: {
      title: "Size × color combinations",
      count: "{on} / {total} available",
      hint: "Checked = this color exists in this size. Click a cell, a size header (whole column) or a color name (whole row); saves right away. Unavailable ones are turned off automatically in profiles and listings.",
      toggleSize: "Toggle column {size}",
      toggleColor: "Toggle row {color}"
    },
    media: {
      title: "Fixed images",
      hint: "The model's fixed images such as size chart, color chart and care instructions. On draft upload they are added after the mockups and the profile's fixed photos, in this order (only those with \"Add to listing\"). Drive: Catalog images folder.",
      nameLabel: "Image name",
      namePh: "e.g. Size Chart",
      nameHint: "The file name is built from this name (e.g. comfort-colors-1717-size-chart.png). If empty, the uploaded file's name is used.",
      upload: "Upload photo",
      empty: "No fixed images yet. Upload a photo or build a chart.",
      include: "Add to listing",
      left: "Move left",
      right: "Move right",
      chart: "Chart",
      pending: "Uploading…",
      failed: "Upload failed",
      added: "Added: {name}",
      confirmDelete: "Delete \"{name}\"? The Drive file is moved to trash.",
      noDrive: "Google Drive is not connected; to upload images go to Settings → Google Drive."
    },
    multi: {
      title: "Create profile",
      subtitle: "A profile from one or more models.",
      noModels: "The catalog has no models. Add a main type, brand and model first.",
      colorN: "{count} colors",
      main: "Main",
      mainHint: "Main model: the listing's Etsy category and the {brand} {fabric} {care} codes come from it.",
      makeMain: "Make main",
      styleLabel: "Style name",
      check: "Check",
      pickHint: "Pick models on the left.",
      single: "One model: Size × Color.",
      multi: "{count} models: Style × Size × Color.",
      sizes: "Sizes ({count})",
      colors: "{count} colors",
      products: "{enabled} on / {total} combinations (Etsy limit {cap})",
      closed: "{count} combinations off",
      missingSizes: "Missing sizes: {list}",
      missingColors: "Missing colors: {list}",
      photos: "Model images added to listings: {count}",
      ok: "The profile can be created.",
      name: "Profile name (optional)",
      namePh: "Empty = from model names",
      create: "Create profile",
      createHint: "The profile is created inactive and local; set prices in the profile editor. Nothing is sent to Etsy.",
      withOthers: "Create a profile together with other models →",
      err: {
        dupLabels: "Style names must differ.",
        emptyLabel: "Give every model a Style name.",
        noSizes: "The selected models have no sizes.",
        noColors: "The selected models have no colors.",
        tooManySizes: "A variation can have at most 70 sizes.",
        tooManyColors: "A variation can have at most 70 colors.",
        tooManyProducts: "The number of combinations exceeds Etsy's limit; use fewer models or colors.",
        noneEnabled: "No combination is on.",
        noModels: "No catalog model is linked to this profile.",
        valueTooLong: "A size value is over 20 characters; shorten the model label (e.g. \"Youth Sweat\")."
      },
      warn: {
        modelNoColors: "A model has no colors selected; all its combinations will be off.",
        noCosts: "A model has no size costs; the profit calculation will be incomplete.",
        colorsDropped: "Some colors didn't fit the 400-variation limit; the most shared colors were picked."
      },
      maxSize: "Largest size",
      allSizes: "All",
      dropped: "{count} colors didn't fit the 400 limit (max {limit} colors; the most shared ones were picked):",
      layout: "Variation layout",
      layouts: {
        combined: "Combined (T-shirt / S)",
        split: "Separate (Style × Size)"
      },
      layoutHint: {
        combined: "One Size list: each model only with its own sizes; more colors fit the same 400 limit.",
        split: "Style and Size are picked separately; sizes merge and missing ones are closed (fewer colors fit)."
      }
    },
    sync: {
      title: "Catalog models",
      hint: "This profile was built from catalog models. When sizes, colors, combinations or costs change on a model, use \"Update from models\"; prices are kept.",
      run: "Update from models",
      previewHint: "Changes to apply (this profile only; listings are sent to Etsy separately):",
      none: "No changes; the profile matches the models.",
      added: "{name} to add: {list}",
      removed: "{name} to remove: {list}",
      closed: "{count} combinations will be turned off",
      opened: "{count} combinations will be turned on",
      costs: "Costs will be updated",
      apply: "Apply",
      done: "Profile updated from the models.",
      linked: "{count} blank mockups linked to the profile.",
      mediaTitle: "Model images (including charts)",
      mediaEmpty: "The linked models have no fixed images yet. Add them on the model page in the catalog.",
      mediaHint: "Added after the profile photos when sending drafts. Untick the ones you don't want in this profile."
    },
    mock: {
      title: "Blank mockups",
      matched: "{count} blank mockups fit this model (color + type).",
      allGood: "all good",
      noBox: "{count} mockups have no print box",
      missing: "Colors without a mockup: {list}",
      noBoxTitle: "{count} mockups have no print box",
      noBoxHint: "Designs can't be placed on mockups without a print box. Draw the box on the Blank mockups page.",
      missingTitle: "{count} colors have no blank mockup",
      cardBadge: "{count} warnings",
      cardHint: "Some mockups have no print box or some colors have no mockup.",
      tableHint: "Blank mockup status for each color (color + garment type). From a missing row, Mockup templates opens with that color selected.",
      noColors: "This model has no colors.",
      state: {
        all: "All",
        ready: "Ready",
        noBox: "No print area",
        missing: "No mockup"
      },
      col: {
        color: "Color",
        state: "Status",
        mockups: "With box / mockups"
      },
      action: {
        upload: "Upload mockup",
        box: "Draw box"
      },
      category: "Category",
      theme: "Theme",
      addNew: "+ New",
      newPh: "New value, Enter"
    },
    age: {
      adult: "Adult",
      youth: "Youth",
      baby: "Baby"
    },
    gender: {
      Male: "Male",
      Female: "Female"
    },
    place: {
      front: "Chest",
      back: "Back",
      pocket: "Pocket (left chest)",
      collar: "Neck / Collar",
      shoulder_right: "Right Shoulder",
      shoulder_left: "Left Shoulder",
      sleeve: "Right Sleeve Outer",
      sleeve_right_inner: "Right Sleeve Inner",
      sleeve_left_outer: "Left Sleeve Outer",
      sleeve_left_inner: "Left Sleeve Inner"
    },
    angle: {
      front: "Front",
      back: "Back",
      right: "Right side",
      left: "Left side",
      close_print: "Close-up – Print",
      close_pocket: "Close-up – Pocket",
      close_neck: "Close-up – Neck",
      close_sleeve: "Close-up – Sleeve",
      close_fabric: "Close-up – Fabric"
    },
    person: {
      label: "Person",
      none: "— (everyone)",
      dad: "Dad",
      mom: "Mom",
      girl: "Girl",
      boy: "Boy",
      baby_girl: "Baby girl",
      baby_boy: "Baby boy",
      man: "Man",
      woman: "Woman",
      bride: "Bride",
      maid_of_honor: "Maid of honor",
      bridesmaid: "Bridesmaid",
      groom: "Groom",
      p1: "Person 1",
      p2: "Person 2",
      p3: "Person 3",
      p4: "Person 4",
      p5: "Person 5",
      p6: "Person 6",
      designLabel: "Whose design",
      designHint: "In family / couple / bridal / group mockups each box gets that person's design; empty = single-person design."
    }
  },
  studio: {
    noKey: "No Gemini API key. Add the GEMINI_API_KEY environment variable in Vercel and redeploy (Settings → AI).",
    noDrive: "Google Drive is not connected; generated images are saved to Drive. Connect it in Settings.",
    placement: {
      front: "Front",
      back: "Back",
      sleeve: "Sleeve",
      pocket: "Pocket",
      neck: "Neck"
    },
    variant: {
      base: "Base",
      dark: "Dark ink",
      light: "Light ink",
      neutral: "Neutral"
    },
    variantHint: {
      dark: "For light shirts; generated on a white background.",
      light: "For dark shirts; generated on a black background.",
      neutral: "Reads on both light and dark shirts; generated on magenta."
    },
    prompt: {
      subtitle: "Create design prompts from a niche.",
      formTitle: "Generate prompts",
      formHint: "Text model: {model}. Cost per prompt is tiny (10 prompts ≈ $0.004).",
      keyword: "Niche / search phrase",
      keywordPh: "e.g. teacher valentine, retro mama, dog dad",
      keywordRequired: "Enter a niche or phrase.",
      count: "Count",
      spec: "Set / personalization",
      noSpec: "None (single design)",
      styles: "Styles (empty = model decides)",
      audience: "Target audience",
      includeText: "Include text in the design",
      textHintPh: "Text ideas (optional), e.g. Teach Love Inspire",
      notes: "Notes",
      notesPh: "e.g. pastel colors, heart motif, kid drawing style",
      generate: "Generate {count} prompts",
      addManual: "Add prompt manually",
      titlePh: "Title",
      manualPh: "Image prompt (English recommended)",
      saveManual: "Save prompt",
      created: "{count} prompts added.",
      filter: {
        all: "All",
        new: "New",
        generated: "Generated"
      },
      selected: "{count} selected",
      archive: "Archive",
      confirmDelete: "Delete {count} prompts? Generated images are kept.",
      toGenerate: "Generate designs from selected ({count})",
      empty: "No prompts yet. Pick from Ideas above or generate for a single niche with the form.",
      generated: "{count} images",
      text: "Text",
      textPh: "Text in the design (empty = no text)"
    },
    bulk: {
      title: "Generate prompts from Ideas",
      perIdea: "Per niche",
      run: "Generate {count} prompts",
      done: "{count} prompts generated ({ideas} niches).",
      fromNiche: "Generate prompts for this niche"
    },
    gen: {
      subtitle: "Create designs from prompts.",
      pickPrompts: "Prompts",
      pickHint: "Select the prompts to generate. For new prompts:",
      selectNew: "Select new",
      options: "Generation settings",
      model: "Image model",
      size: "Size",
      aspect: "Aspect",
      variants: "Variants",
      jobs: "{prompts} prompts → {images} images",
      estimate: "Estimated cost: ${usd}",
      sizeFallback: "This model does not support the selected size; 1K will be used.",
      spent: "Last 30 days: ${usd} ({count} images)",
      run: "Generate {count} images",
      stop: "Stop",
      progress: "{done}/{total} done, {failed} errors",
      done: "{count} images generated.",
      note: "Images are generated one by one (a 4K image may take 30-90 s). Keep the page open. 2K or 4K is recommended for print.",
      recent: "Recently generated",
      noImages: "No images yet.",
      failed: "Generation failed",
      confirmDelete: "Delete {count} images? Drive files are moved to trash.",
      personalHint: "personalizable: text area left empty",
      openEditor: "Open in editor"
    },
    clean: {
      subtitle: "Remove background, clean up, trim.",
      settings: "Cleanup settings",
      settingsHint: "The background color is known from the variant (white / black / magenta). Try Preview on one image first.",
      tolerance: "Background tolerance",
      feather: "Soft edge",
      specks: "Speck removal (smallest island)",
      off: "Off",
      speckPx: "Specks smaller than {px} px",
      outerOnly: "Outer background only",
      outerOnlyHint: "Keeps the background color inside the design (e.g. white letter counters).",
      trim: "Trim margin",
      skipKey: "Don't remove background (already transparent)",
      preview: "Preview",
      previewing: "Preparing preview…",
      previewTitle: "Preview (on light and dark)",
      report: "{w} × {h} px · {specks} specks removed",
      actions: "Actions",
      working: "Working {done}/{total}…",
      zip: "Clean and download ZIP ({count})",
      section: "Section",
      noSections: "Create a section first.",
      export: "Clean and export to section ({count})",
      exportHint: "Each prompt becomes a SKU; its variants become that SKU's designs (with ink tone). Mockups and listings are then made in Create listings.",
      exporting: "Exporting {done}/{total}…",
      exportedOk: "{count} SKUs exported to the section.",
      exported: "Exported",
      showExported: "Show exported too",
      empty: "Nothing to clean. Generate images in Generate designs first.",
      api: "External background removal",
      apiNone: "No API key (REMOVE_BG_API_KEY or PHOTOROOM_API_KEY). Local cleanup is enough for most flat backgrounds; prices are on the API pricing page.",
      apiRun: "Remove with {provider} ({count})"
    },
    spec: {
      subtitle: "Multi-part and personalizable designs.",
      new: "New definition",
      empty: "No definitions yet.",
      hint: "Each part becomes its own prompt per design; fields are what the buyer fills in.",
      name: "Name",
      namePh: "e.g. Family reunion front+back, Named teacher tee",
      kindLabel: "Type",
      kind: {
        single: "Single design",
        multi: "Multi (set)",
        personal: "Personalizable"
      },
      parts: "Parts (placement)",
      partsHint: "E.g. Front: small pocket logo, Back: large main design, Sleeve: year.",
      addPart: "Add part",
      partNotePh: "What goes on this part?",
      fields: "Personalization fields",
      fieldsHint: "Information the buyer types. Each field is written in the design as a fixed placeholder (NAME, YEAR, CUSTOM TEXT…); you replace it with the buyer's info before printing.",
      addField: "Add field",
      fieldLabel: "Field (e.g. Name)",
      fieldExample: "Example (e.g. Emma)",
      fieldMax: "Max characters",
      required: "Required",
      promptNotes: "Prompt notes",
      promptNotesPh: "e.g. text area centered on chest, script font, year on sleeve",
      instructions: "Buyer instructions (Etsy personalization)",
      instructionsHint: "Etsy accepts up to 1024 characters. Paste it into the profile's personalization question.",
      autoInstructions: "Build from fields",
      copy: "Copy",
      copied: "Copied",
      saved: "Definition saved",
      confirmDelete: "Delete the definition \"{name}\"? Prompts are kept.",
      toPrompts: "Generate prompts with this",
      promptCount: "{count} prompts",
      needFields: "Add at least one field for personalization",
      placeholder: "Placeholder",
      placeholderHint: "Fixed text written in the design as is (uppercase), e.g. NAME",
      presets: "Quick field:",
      samples: "Sample value sets",
      sampleCount: "How many samples",
      autoSamples: "Auto fill",
      addSample: "Add sample",
      samplesHint: "Sample values ({placeholders}) are used in the editor for listing and mockup images; no image regeneration needed, it's free.",
      samplesCost: "{count} sample sets; each becomes an image instantly in the editor ($0)."
    },
    price: {
      geminiOn: "Connected (GEMINI_API_KEY set)",
      geminiOff: "No key"
    },
    settings: {
      tab: "AI",
      title: "Design studio (Gemini)",
      hint: "Model choice for prompt and design generation. The API key lives in a server environment variable and is not entered here.",
      step1: "Create a Gemini API key at aistudio.google.com (billing must be on; image models have no free tier).",
      step2: "Vercel → Project → Settings → Environment Variables: add GEMINI_API_KEY (Production and Development).",
      step3: "Redeploy. Optional: REMOVE_BG_API_KEY or PHOTOROOM_API_KEY.",
      textModel: "Text model (prompts)",
      imageModel: "Image model",
      custom: "Other model ID…",
      bgApis: "External background APIs",
      bgOn: "Active: {list}",
      bgOff: "None — local cleanup is used."
    },
    err: {
      api: "Gemini request failed.",
      auth: "Gemini key is invalid or unauthorized.",
      rate: "Gemini rate limit reached; try again shortly.",
      model: "Model not found or not supported.",
      network: "Could not reach Gemini.",
      blocked: "The request was blocked by the safety filter.",
      empty: "Gemini returned an empty response.",
      noImage: "Gemini returned no image.",
      noKey: "GEMINI_API_KEY is not set.",
      noPrompts: "No prompts could be read from the response; try again.",
      notFound: "Record not found.",
      promptShort: "The prompt must be at least 10 characters.",
      name: "Name is required.",
      nameTaken: "\"{name}\" already exists.",
      drive: "Google Drive is not connected.",
      invalid: "Invalid request."
    },
    tpl: {
      subtitle: "Templates with editable text.",
      newTitle: "New template",
      newHint: "Pick a prompt with generated images. Variant images (light, dark, neutral), the set's fields and samples are taken; Gemini looks at the image and suggests a text layout (≈$0).",
      noPrompts: "No prompts with images yet.",
      create: "Create template",
      starHint: "★ = prompt generated with a personalization set. Variant count in parentheses.",
      empty: "No templates yet.",
      confirmDelete: "Delete the template \"{name}\"? Images are kept.",
      noAiLayout: "AI layout not available (no key or error); default layout used.",
      back: "Templates",
      unsaved: "Unsaved",
      saved: "Template saved",
      suggest: "Suggest AI layout",
      suggestConfirm: "You have unsaved changes. Text layers will be replaced by the AI suggestion; continue?",
      suggested: "{count} text layers suggested.",
      layers: "Layers",
      artwork: "Artwork",
      addField: "Add field",
      addText: "Add fixed text",
      newText: "Text",
      removeBg: "Remove background",
      showShirt: "Preview on shirt color",
      previewValues: "Preview:",
      pickSample: "Pick a sample…",
      noVariantImage: "No image for this variant.",
      canvasHint: "Drag layers, resize from corners, rotate with the top handle. Ctrl+S saves. What you see equals the print file.",
      textProps: "Text",
      pickLayer: "Properties",
      pickLayerHint: "Select a layer on the canvas or in the list.",
      centerX: "Center horizontally",
      centerY: "Center vertically",
      forward: "Bring forward",
      backward: "Send backward",
      font: "Font",
      uploadFont: "Upload font",
      uploadingFont: "Uploading font…",
      fontNamePrompt: "Font name (as shown in the list):",
      fontAdded: "Font added: {name}",
      deleteFontConfirm: "Delete the font \"{name}\"? Templates using it fall back to the default font.",
      size: "Size (px)",
      angle: "Angle",
      spacing: "Letter spacing",
      lineHeight: "Line height",
      curve: "Curve",
      curveWidth: "Curve width (px)",
      fill: "Color (per variant)",
      colorToAll: "Apply this color to all variants",
      stroke: "Outline",
      strokeWidth: "Outline width",
      strokeColor: "Outline color",
      shadow: "Shadow",
      blur: "Blur",
      shadowColor: "Shadow color",
      width: "Width (px)",
      opacity: "Opacity",
      tabs: {
        samples: "Samples & listing",
        order: "Order file",
        bulk: "Bulk orders",
        etsy: "Etsy instructions",
        copy: "Copy"
      },
      outVariants: "Variants:",
      samplesHint: "Listing and mockup images with sample names. Each sample × selected variant becomes a PNG (4500×5400, 300 ppi, transparent).",
      addCurrent: "Add preview values",
      downloadSamples: "Download samples ({count})",
      exportSection: "Export to section as SKU ({count})",
      exportHint: "With the first sample, each variant becomes a design; mockups and listings are made in Create listings.",
      exported: "SKU created: {code}",
      orderHint: "Enter the buyer's info; print files download for the selected variants.",
      previewOrder: "Show on canvas",
      downloadOrder: "Download print file",
      tooLong: "Field over its limit: {fields}",
      bulkHint: "One order per line; values separated by comma, tab or ; in this order: {fields}.",
      bulkCount: "{rows} orders → {files} files",
      downloadBulk: "Download all as ZIP",
      copyHint: "Copy this text layout to another design (another prompt's images) or open a new copy of the same design.",
      copySame: "Same design (copy)",
      copyRun: "Copy and open",
      err: {
        noImages: "This prompt has no generated images.",
        noLayout: "Could not read the AI layout suggestion; try again.",
        fontName: "Font name is required.",
        fontType: "Only .ttf, .otf, .woff, .woff2 can be uploaded.",
        fontSize: "Font file can be at most 3 MB."
      }
    },
    ideas: {
      hint: "Ideas you added from the Niche calendar (+) and the Niche finder (Add to Ideas). Pick some and set a count per idea; the style, audience, text, notes and set settings of the form below apply to all. Click an idea's name to put it in the form.",
      newPh: "New idea, e.g. retro teacher shirt",
      add: "Add idea",
      open: "Open (idea + designing)",
      anySeason: "All seasons",
      toForm: "Put in the form (generate for one niche)",
      promptCount: "{count} prompts generated from this idea",
      run: "Generate {count} prompts from selected ({ideas} ideas)",
      runHint: "Each idea is a separate Gemini call. An idea with status \"Idea\" becomes \"Designing\" once prompts are generated.",
      capped: "At most {max} ideas at a time."
    }
  },
  colorsPage: {
    view: "View",
    cards: "Cards",
    table: "Table",
    bulk: {
      open: "Bulk add",
      title: "Bulk add colors",
      hint: "One color per line: Name, #hex code, light/dark (garment shade). Code and shade are optional; without a shade it's guessed from the code. Existing names are skipped.",
      summary: "{fresh} new · {existing} already exist · {invalid} invalid",
      invalid: "Invalid lines: {list}",
      add: "Add {count} colors",
      done: "{added} colors added, {skipped} already existed.",
      overLimit: "Color limit reached; {count} colors were not added.",
      light: "light",
      dark: "dark"
    }
  },
  costs: {
    title: "General product costs",
    hint: "Fixed costs added to every item sold (USD). The blank product itself is entered on the model in Catalog, per size. Profit: sale − Etsy fees − blank − these − Ads.",
    print: "Print (DTF/DTG)",
    packaging: "Packaging",
    shipping: "Shipping label",
    other: "Other",
    saved: "Costs saved.",
    total: "Total per item: {total}"
  },
  sales2: {
    title: "Sales",
    subtitle: "Orders, fees, cost and profit.",
    synced: "{orders} orders read.",
    lastSync: "Last update: {at}",
    neverSynced: "Not read yet",
    firstSync: "No orders yet. Open Syncs in the top bar and run Sales to read the last year's orders (may take a few minutes). After that it updates every night.",
    preset: {
      "7": "7 days",
      "30": "30 days",
      "90": "90 days",
      month: "This month",
      lastMonth: "Last month",
      year: "This year"
    },
    from: "From",
    to: "To",
    apply: "Apply",
    kpi: {
      revenue: "Revenue",
      fees: "Etsy fees",
      cost: "Product cost",
      ads: "Etsy Ads",
      profit: "Net profit",
      margin: "Margin",
      orders: "Orders / units"
    },
    chart: "Daily revenue and profit",
    tabs: {
      listings: "Listings",
      style: "Model (Style)",
      size: "Size",
      color: "Color"
    },
    col: {
      listing: "Listing",
      value: "Value",
      units: "Units"
    },
    empty: "No sales in this period.",
    unknownCost: "{count} without cost",
    unknownCostHint: "No cost was found for these sales (the listing has no profile, or the profile/model has no cost); profit looks higher than it is.",
    unknownCostTotal: "{count} units have unknown cost; net profit may look higher than it is. Enter costs on profiles or catalog models.",
    err: {
      failed: "Could not read from Etsy"
    },
    ads: {
      cardTitle: "Etsy Ads tables",
      cardHint: "The Etsy API gives no per-listing Ads spend. Copy the listings table from Etsy → Marketing → Etsy Ads for a period and paste it; spend is matched to listings and prorated into period reports.",
      paste: "Paste Ads table",
      none: "No Ads table yet.",
      title: "Etsy Ads table",
      hint: "In the Etsy Ads dashboard pick the date range, copy the listings table including the header row (or download CSV) and paste it here. Adding the same period again replaces the old one.",
      placeholder: "Listing\tViews\tClicks\tOrders\tRevenue\tSpend\n…",
      preview: "Preview",
      save: "Save {count} rows",
      saved: "{rows} rows saved ({matched} matched to listings).",
      clicks: "Clicks",
      spend: "Spend",
      revenue: "Ads revenue",
      match: "Listing",
      unmatched: "not matched",
      importLine: "{rows} rows · {matched} matched · {spend}",
      confirmDelete: "Delete the Ads table for this period?",
      err: {
        empty: "The table is empty or has one row.",
        noHeader: "No header row found: copy the table together with the \"Listing\" and \"Spend\" columns.",
        noRows: "No rows found."
      }
    }
  },
  syncPanel: {
    aria: "Syncs",
    title: "Syncs",
    description: "Status of every sync.",
    openSettings: "Open in Settings",
    run: "Run",
    check: "Check",
    checkAll: "Check all",
    safety: "Etsy is only read; nothing is deleted in Drive.",
    nightly: "nightly",
    nightlyLast: "Last nightly check {time}",
    cronMissing: "CRON_SECRET is not set, so the nightly check doesn't run.",
    listingsDone: "Listings read: {created} new, {updated} updated.",
    status: {
      ok: "OK",
      issues: "Attention",
      error: "Error",
      skipped: "Skipped",
      never: "Never run"
    },
    items: {
      listings: {
        name: "Listings",
        desc: "Pulls your Etsy listings into the app (read only)."
      },
      sales: {
        name: "Sales",
        desc: "Reads Etsy orders; also runs by itself every night."
      },
      "sections-etsy": {
        name: "Sections",
        desc: "Compares Etsy shop sections with the ones in the app."
      },
      "etsy-refs": {
        name: "Shipping and returns",
        desc: "Checks that shipping, return and processing settings used in profiles still exist on Etsy."
      },
      "drive-folders": {
        name: "Drive folders",
        desc: "Checks that section, profile and SKU folders are in place in Drive."
      },
      "profile-blank-mockups": {
        name: "Mockup templates",
        desc: "Checks blank mockup files in Drive and their names."
      },
      "profile-media": {
        name: "Profile photos",
        desc: "Checks profiles' fixed photos and videos in Drive."
      },
      designs: {
        name: "Design files",
        desc: "Checks SKU design files in Drive and their names."
      },
      "generated-mockups": {
        name: "Generated mockups",
        desc: "Checks that generated mockup images still exist in Drive."
      }
    }
  },
  drv: {
    open: "Open",
    path: "Folder path",
    home: "Main folder",
    search: "Search Drive",
    searchResults: "Search: \"{q}\"",
    clear: "Clear",
    empty: "This folder is empty.",
    truncated: "Showing the first 500 items; narrow the search.",
    google: "Not here? Pick from Google",
    selected: "{count} selected",
    pick: "Select",
    pickFolder: "Select folder",
    pickThisFolder: "Select this folder",
    needFull: "Only the app's folders are visible right now. Reconnect Drive once to see all of Drive.",
    reconnect: "Settings → Google Drive",
    scope: {
      my: "My Drive",
      shared: "Shared with me",
      app: "App folder"
    }
  },
  lt: {
    add: "Add",
    addPh: "Type, then press Add or Enter",
    empty: "Nothing added yet.",
    tooLong: "At most {max} characters.",
    duplicate: "\"{value}\" is already in the list.",
    limit: "You can add at most {max}.",
    valueAria: "Value {n}",
    up: "Move up",
    down: "Move down",
    remove: "Remove {value}"
  },
  scope: {
    category: "Category",
    brand: "Brand",
    all: "All categories",
    allBrands: "All brands",
    hint: "Profiles, colors and mockup templates work within this category / brand.",
    loading: "Updating…"
  },
  nichePulse: {
    failed: "Couldn't reach the source; try again shortly.",
    refresh: "Refresh",
    loading: "Loading…",
    empty: "No results.",
    searchEtsy: "Search Etsy",
    analyze: "Analyze search bar",
    tabs: {
      trends: "Trends",
      news: "News",
      bar: "Search bar"
    },
    trends: {
      title: "Rising US searches today",
      hint: "Google Trends daily trends (US) with related news. Search a trend on Etsy or see what buyers type about it.",
      traffic: "{n} searches"
    },
    news: {
      title: "News",
      hint: "US news (Google News). Type a topic or pick one; turn headlines into niches.",
      go: "Get news"
    },
    bar: {
      title: "Search bar analysis: what do buyers type?",
      hint: "Collects search suggestions for \"etsy <keyword>\" plus a–z: most typed phrases, who searches (mom, teacher, kids…), which product and which modifiers. Etsy blocks its own suggestion list, so Google's Etsy searches are used.",
      busy: "Collecting 28 suggestion lists…",
      phrases: "Typed phrases ({count})",
      hitsTitle: "In how many suggestion lists it appeared",
      audiences: "Who searches",
      products: "Which product",
      modifiers: "Modifiers (niches)"
    }
  },
  ideasPage: {
    title: "Ideas",
    subtitle: "All ideas from the niche finder and calendar by stage: new ideas, ideas with prompts and ideas with images.",
    emptyTitle: "No ideas yet",
    emptyHint: "Add a niche search or a calendar niche keyword as an idea; they gather here.",
    toNiche: "Go to niche finder",
    none: "No ideas at this stage.",
    stages: {
      new: "New ideas",
      prompt: "Prompt created",
      image: "Image created"
    },
    hints: {
      new: "No prompt yet. Create prompts from this idea in the prompt generator.",
      prompt: "Prompt ready, no image yet. Move on with Generate design.",
      image: "Ideas with generated images; clean them and export to a section."
    },
    promptCount: "{count} prompts",
    imageCount: "{count} images",
    actions: {
      niche: "Niche analysis",
      prompt: "Create prompt",
      generate: "Generate image"
    }
  },
  badges: {
    tab: "Mockup badges",
    title: "Mockup badges",
    enabled: "Add badges",
    hint: "Adds the color name and short texts such as \"Made in USA\" or \"Fast Shipping\" on top of generated mockups. Write texts in English for Etsy buyers. Color chart mockups get no color name.",
    showColor: "Show color name",
    colorPosition: "Color name position",
    texts: "Texts (up to 4)",
    textsPosition: "Texts position",
    theme: "Style",
    themes: {
      dark: "Dark",
      light: "Light",
      accent: "Accent"
    },
    accent: "Badge color",
    size: "Size",
    save: "Save",
    saved: "Mockup badges saved; they are added to the next generations.",
    preview: "Preview (sample color: Pepper)",
    off: "Off: no badges are added. The preview shows how they look when on.",
    pos: {
      "top-left": "Top left",
      "top-right": "Top right",
      "bottom-left": "Bottom left",
      "bottom-right": "Bottom right",
      bottom: "Bottom center"
    }
  }
};
