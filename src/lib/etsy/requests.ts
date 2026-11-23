// Etsy isteklerinin TEK tanimi. Hem RealEtsyApi (gercek gonderim) hem de deneme modu (buildPushPlan) ayni
// fonksiyonlari kullanir; boylece "ne gidecek" ile "ne gitti" birebir ayni olur. Saf; "server-only" yok.
// Kaynak: https://www.etsy.com/openapi/generated/oas/3.0.0.json
import { encodeFormFields } from "./encode";
import type {
  CreateDraftListingInput,
  UpdateInventoryInput,
  UpdateListingInput,
  ListingTranslationInput,
  UpdateListingPropertyInput,
  UpdatePersonalizationInput,
} from "./types";

type Id = string | number;

export type EtsyRequestBody =
  | { kind: "none" }
  | { kind: "form"; fields: Record<string, string> }
  | { kind: "json"; json: unknown }
  | {
      kind: "multipart";
      fields: Record<string, string>;
      file: { field: string; filename: string; contentType: string; size: number | null };
    };

export type EtsyRequestSpec = {
  /** Etsy operationId */
  op: string;
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  path: string;
  query?: Record<string, string>;
  body: EtsyRequestBody;
};

const none: EtsyRequestBody = { kind: "none" };

/** `state` hicbir yazma govdesinde gonderilmez (uygulama ilani yayinlamaz). */
function assertNoState(input: object): void {
  if ("state" in input) throw new Error("Etsy gövdesine 'state' eklenemez: uygulama ilanları yalnızca taslak olarak gönderir.");
}

export const req = {
  createDraftListing(shop: Id, input: CreateDraftListingInput): EtsyRequestSpec {
    assertNoState(input);
    return {
      op: "createDraftListing",
      method: "POST",
      path: `/shops/${shop}/listings`,
      body: { kind: "form", fields: encodeFormFields(input) },
    };
  },
  updateListing(shop: Id, listing: Id, input: UpdateListingInput): EtsyRequestSpec {
    assertNoState(input);
    return {
      op: "updateListing",
      method: "PATCH",
      path: `/shops/${shop}/listings/${listing}`,
      body: { kind: "form", fields: encodeFormFields(input) },
    };
  },
  /** Yalnizca uygulamanin KENDI olusturdugu ilan (sahiplik kilidi); cagiran once durumun "draft" oldugunu dogrulamalidir. */
  deleteListing(listing: Id): EtsyRequestSpec {
    return { op: "deleteListing", method: "DELETE", path: `/listings/${listing}`, body: none };
  },
  createShopSection(shop: Id, title: string): EtsyRequestSpec {
    return { op: "createShopSection", method: "POST", path: `/shops/${shop}/sections`, body: { kind: "form", fields: encodeFormFields({ title }) } };
  },
  /**
   * Etsy: 3 varyasyonlu envanter YALNIZCA `max_variations_supported=3` sorgu parametresiyle kabul edilir (2 | 3);
   * en fazla 2 varyasyonda parametre gonderilmez. Parametre girdiden (urunlerdeki property_values sayisi) turetilir,
   * boylece gercek gonderim ve deneme modu ayni istegi uretir. Yol degismez: sahiplik kilidi (yol bazli) aynen gecerlidir.
   */
  updateListingInventory(listing: Id, input: UpdateInventoryInput): EtsyRequestSpec {
    const maxVariations = input.products.reduce((m, p) => Math.max(m, p.property_values.length), 0);
    const spec: EtsyRequestSpec = {
      op: "updateListingInventory",
      method: "PUT",
      path: `/listings/${listing}/inventory`,
      body: { kind: "json", json: input },
    };
    if (maxVariations >= 3) spec.query = { max_variations_supported: "3" };
    return spec;
  },
  uploadListingImage(
    shop: Id,
    listing: Id,
    f: { filename: string; contentType: string; size: number | null; rank?: number; altText?: string },
  ): EtsyRequestSpec {
    return {
      op: "uploadListingImage",
      method: "POST",
      path: `/shops/${shop}/listings/${listing}/images`,
      body: {
        kind: "multipart",
        fields: encodeFormFields({ rank: f.rank, alt_text: f.altText }),
        file: { field: "image", filename: f.filename, contentType: f.contentType, size: f.size },
      },
    };
  },
  /**
   * Varyasyon gorselleri (Etsy OpenAPI: operationId updateVariationImages; yontem POST, govde JSON). Mevcut tum varyasyon
   * gorsellerini TAMAMEN degistirir; yalnizca tek ozellik (property_id) icin gonderilebilir. Yol `/shops/{shop}/listings/{id}/...`
   * oldugundan sahiplik kilidi (yalnizca uygulamanin kendi ilani) aynen uygulanir. Deneme planinda degerler yer tutucu olabilir.
   */
  updateVariationImages(shop: Id, listing: Id, input: { variation_images: { property_id: Id; value_id: Id; image_id: Id }[] }): EtsyRequestSpec {
    return {
      op: "updateVariationImages",
      method: "POST",
      path: `/shops/${shop}/listings/${listing}/variation-images`,
      body: { kind: "json", json: input },
    };
  },
  deleteListingImage(shop: Id, listing: Id, image: Id): EtsyRequestSpec {
    return { op: "deleteListingImage", method: "DELETE", path: `/shops/${shop}/listings/${listing}/images/${image}`, body: none };
  },
  uploadListingVideo(shop: Id, listing: Id, f: { filename: string; contentType: string; size: number | null }): EtsyRequestSpec {
    return {
      op: "uploadListingVideo",
      method: "POST",
      path: `/shops/${shop}/listings/${listing}/videos`,
      body: {
        kind: "multipart",
        fields: encodeFormFields({ name: f.filename }),
        file: { field: "video", filename: f.filename, contentType: f.contentType, size: f.size },
      },
    };
  },
  deleteListingVideo(shop: Id, listing: Id, video: Id): EtsyRequestSpec {
    return { op: "deleteListingVideo", method: "DELETE", path: `/shops/${shop}/listings/${listing}/videos/${video}`, body: none };
  },
  updateListingPersonalization(shop: Id, listing: Id, input: UpdatePersonalizationInput): EtsyRequestSpec {
    return {
      op: "updateListingPersonalization",
      method: "POST",
      path: `/shops/${shop}/listings/${listing}/personalization`,
      query: { supports_multiple_personalization_questions: "true" },
      body: { kind: "json", json: input },
    };
  },
  deleteListingPersonalization(shop: Id, listing: Id): EtsyRequestSpec {
    return { op: "deleteListingPersonalization", method: "DELETE", path: `/shops/${shop}/listings/${listing}/personalization`, body: none };
  },
  updateListingProperty(shop: Id, listing: Id, propertyId: Id, input: UpdateListingPropertyInput): EtsyRequestSpec {
    return {
      op: "updateListingProperty",
      method: "PUT",
      path: `/shops/${shop}/listings/${listing}/properties/${propertyId}`,
      body: { kind: "form", fields: encodeFormFields(input) },
    };
  },
  /**
   * Ilan cevirisi (Etsy OpenAPI: createListingTranslation POST / updateListingTranslation PUT; govde x-www-form-urlencoded:
   * title, description zorunlu; tags virgulle ayrilmis). Yol `/shops/{shop}/listings/{id}/...` oldugundan sahiplik kilidi
   * (yalnizca uygulamanin kendi ilani) aynen uygulanir. Dil: Etsy IETF etiketi (de, fr, ...; "tr" Etsy tarafindan desteklenmez).
   */
  createListingTranslation(shop: Id, listing: Id, language: string, input: ListingTranslationInput): EtsyRequestSpec {
    return {
      op: "createListingTranslation",
      method: "POST",
      path: `/shops/${shop}/listings/${listing}/translations/${language}`,
      body: { kind: "form", fields: encodeFormFields({ title: input.title, description: input.description, tags: input.tags }) },
    };
  },
  updateListingTranslation(shop: Id, listing: Id, language: string, input: ListingTranslationInput): EtsyRequestSpec {
    return {
      op: "updateListingTranslation",
      method: "PUT",
      path: `/shops/${shop}/listings/${listing}/translations/${language}`,
      body: { kind: "form", fields: encodeFormFields({ title: input.title, description: input.description, tags: input.tags }) },
    };
  },
  // --- okuma ---
  getShopSections(shop: Id): EtsyRequestSpec {
    return { op: "getShopSections", method: "GET", path: `/shops/${shop}/sections`, body: none };
  },
  getListing(listing: Id): EtsyRequestSpec {
    return { op: "getListing", method: "GET", path: `/listings/${listing}`, body: none };
  },
  getListingInventory(listing: Id): EtsyRequestSpec {
    return { op: "getListingInventory", method: "GET", path: `/listings/${listing}/inventory`, body: none };
  },
  getListingImages(listing: Id): EtsyRequestSpec {
    return { op: "getListingImages", method: "GET", path: `/listings/${listing}/images`, body: none };
  },
  getListingVideos(listing: Id): EtsyRequestSpec {
    return { op: "getListingVideos", method: "GET", path: `/listings/${listing}/videos`, body: none };
  },
  getListingPersonalization(listing: Id): EtsyRequestSpec {
    return { op: "getListingPersonalization", method: "GET", path: `/listings/${listing}/personalization`, body: none };
  },
};
