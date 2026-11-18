import "server-only";
import type {
  CreateDraftListingInput,
  EtsyListingInventory,
  EtsyListingImage,
  EtsyListingState,
  EtsyListingsPage,
  EtsyProductionPartner,
  EtsyReadinessStateDefinition,
  EtsyReceiptsPage,
  EtsyReturnPolicy,
  EtsySellerTaxonomyNode,
  EtsyShippingProfile,
  EtsyShop,
  EtsyShopSection,
  EtsyShopListing,
  EtsyTaxonomyProperty,
  EtsyUser,
  UpdateInventoryInput,
  UpdateListingInput,
  UpdateListingPropertyInput,
  UpdatePersonalizationInput,
} from "./types";
import { assertAppOwnedListing, assertAppOwnedSection } from "./ownership";
import { EtsyOwnershipError, UNKNOWN_WRITE_MESSAGE, classifyEtsyWritePath, requestsActiveState } from "./ownership-core";
import {
  ETSY_ALLOW_PUBLISH,
  ETSY_PUBLISH_BLOCKED_MESSAGE,
  ETSY_WRITES_DISABLED_MESSAGE,
  ETSY_WRITES_ENABLED,
} from "./write-guard";

export const ETSY_API_BASE = "https://api.etsy.com/v3/application";
export const ETSY_TOKEN_URL = "https://api.etsy.com/v3/public/oauth/token";

/** Etsy'den gelen hata. Mesaj, Etsy'nin dondurdugu hata metnidir. */
export class EtsyApiError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = "EtsyApiError";
    this.status = status;
  }
}

/** Bagli bir Etsy hesabi yokken firlatilir. */
export class EtsyNotConnectedError extends Error {
  constructor(message = "Etsy hesabı bağlı değil. Ayarlar sayfasından Etsy'ye bağlanın.") {
    super(message);
    this.name = "EtsyNotConnectedError";
  }
}

/**
 * x-api-key basligini olusturur.
 * Etsy artik basligin "<keystring>:<shared_secret>" bicimde gonderilmesini istiyor.
 * Etsy dokumani farkli bir bicim gerektirirse YALNIZCA bu fonksiyonu degistirin
 * (ornegin sadece keystring dondurmek icin).
 */
export function buildApiKeyHeader(): string {
  const key = process.env.ETSY_API_KEY ?? "";
  const secret = process.env.ETSY_SHARED_SECRET ?? "";
  return secret ? `${key}:${secret}` : key;
}

export type EtsyTokens = {
  accessToken: string;
  refreshToken: string;
  expiresAt: Date;
};

export type EtsyTokenStore = {
  load(): Promise<EtsyTokens>;
  save(tokens: EtsyTokens): Promise<void>;
};

export type ListingsQuery = { state: EtsyListingState; limit?: number; offset?: number };
export type ReceiptsQuery = {
  /** Unix saniye */
  minCreated?: number;
  maxCreated?: number;
  limit?: number;
  offset?: number;
};

export type UploadImageInput = { data: Buffer; filename: string; contentType?: string; rank?: number; altText?: string };

/** Etsy API arayuzu. */
export interface EtsyApi {
  getMe(): Promise<EtsyUser>;
  getShop(): Promise<EtsyShop>;
  getShopSections(): Promise<EtsyShopSection[]>;
  getShopListings(q: ListingsQuery): Promise<EtsyListingsPage>;
  getListing(listingId: number): Promise<EtsyShopListing>;
  createDraftListing(input: CreateDraftListingInput): Promise<EtsyShopListing>;
  updateListing(listingId: number, input: UpdateListingInput): Promise<EtsyShopListing>;
  deleteListing(listingId: number): Promise<void>;
  getListingInventory(listingId: number): Promise<EtsyListingInventory>;
  updateListingInventory(listingId: number, input: UpdateInventoryInput): Promise<EtsyListingInventory>;
  uploadListingImage(listingId: number, input: UploadImageInput): Promise<EtsyListingImage>;
  deleteListingImage(listingId: number, imageId: number): Promise<void>;
  getShippingProfiles(): Promise<EtsyShippingProfile[]>;
  getReturnPolicies(): Promise<EtsyReturnPolicy[]>;
  getReadinessStateDefinitions(): Promise<EtsyReadinessStateDefinition[]>;
  getProductionPartners(): Promise<EtsyProductionPartner[]>;
  getSellerTaxonomyNodes(): Promise<EtsySellerTaxonomyNode[]>;
  /** GET /seller-taxonomy/nodes/{taxonomy_id}/properties */
  getTaxonomyNodeProperties(taxonomyId: number): Promise<EtsyTaxonomyProperty[]>;
  /** POST .../listings/{id}/personalization (yazma; kilitliyken reddedilir) */
  updateListingPersonalization(listingId: number, input: UpdatePersonalizationInput): Promise<void>;
  /** PUT .../listings/{id}/properties/{property_id} (yazma; kilitliyken reddedilir) */
  updateListingProperty(listingId: number, propertyId: number, input: UpdateListingPropertyInput): Promise<void>;
  getShopReceipts(q: ReceiptsQuery): Promise<EtsyReceiptsPage>;
}

const MAX_TRIES = 3;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type RequestOptions = {
  method?: string;
  query?: Record<string, string | number | undefined>;
  json?: unknown;
  form?: FormData;
  /** application/x-www-form-urlencoded govde */
  urlencoded?: URLSearchParams;
  /** Bearer token gerektirmeyen / henuz yokken cagrilan istekler icin */
  skipAuth?: boolean;
};

function extractMessage(body: unknown, fallback: string): string {
  if (body && typeof body === "object") {
    const b = body as Record<string, unknown>;
    if (typeof b.error === "string") return b.error;
    if (typeof b.error_description === "string") return b.error_description;
    if (typeof b.message === "string") return b.message;
  }
  return fallback;
}

/**
 * YALNIZCA TESTLER ICIN: yazma kilidini/yayin kilidini gecersiz kilar ve sahte fetch enjekte eder.
 * Uretimde hic gecirilmez; ayrica yalnizca node test calistiricisinin icinde (NODE_TEST_CONTEXT) dikkate alinir.
 */
export type EtsyTestOverrides = {
  writesEnabled?: boolean;
  allowPublish?: boolean;
  fetch?: typeof fetch;
};

export class RealEtsyApi implements EtsyApi {
  private readonly testOverrides: EtsyTestOverrides | undefined;

  constructor(
    private readonly store: EtsyTokenStore,
    private readonly shopId: string | null,
    testOverrides?: EtsyTestOverrides,
  ) {
    this.testOverrides = process.env.NODE_TEST_CONTEXT ? testOverrides : undefined;
  }

  private requireShopId(): string {
    if (!this.shopId) throw new EtsyNotConnectedError("Etsy mağaza bilgisi bulunamadı. Bağlantıyı yeniden kurun.");
    return this.shopId;
  }

  /**
   * SAHIPLIK KILIDI (global kilidin ALTINDA): Etsy'ye yazan her istek fetch'ten once buradan gecer.
   * Magazadan iceri aktarilan ilan/bolumlere yazma/silme kalici olarak yasaktir; yalnizca uygulamanin kendi
   * olusturdugu kayitlar degistirilebilir. Taninmayan hedef reddedilir. Bkz. ownership.ts.
   */
  private async assertWriteAllowed(method: string, path: string, opts: RequestOptions): Promise<void> {
    const allowPublish: boolean = this.testOverrides?.allowPublish ?? ETSY_ALLOW_PUBLISH;
    if (
      !allowPublish &&
      requestsActiveState({ query: opts.query, json: opts.json, urlencoded: opts.urlencoded, form: opts.form })
    ) {
      throw new EtsyApiError(403, ETSY_PUBLISH_BLOCKED_MESSAGE);
    }
    const target = classifyEtsyWritePath(method, path);
    switch (target.kind) {
      case "create":
        return;
      case "listing":
        return assertAppOwnedListing(target.id);
      case "section":
        return assertAppOwnedSection(target.id);
      default:
        throw new EtsyOwnershipError(UNKNOWN_WRITE_MESSAGE);
    }
  }

  private async getAccessToken(): Promise<string> {
    let tokens = await this.store.load();
    if (tokens.expiresAt.getTime() - Date.now() < 60_000) {
      tokens = await refreshAccessToken(tokens.refreshToken);
      await this.store.save(tokens);
    }
    return tokens.accessToken;
  }

  private async request<T>(path: string, opts: RequestOptions = {}): Promise<T> {
    // SALT-OKUNUR KILIT: magazaya yazan hicbir istek (POST/PUT/PATCH/DELETE) gonderilmez.
    // Bkz. write-guard.ts. Bu kontrol fetch'ten ONCE yapilir; istek agdan hic cikmaz.
    const method = (opts.method ?? "GET").toUpperCase();
    if (method !== "GET") {
      const writesEnabled: boolean = this.testOverrides?.writesEnabled ?? ETSY_WRITES_ENABLED;
      if (!writesEnabled) throw new EtsyApiError(403, ETSY_WRITES_DISABLED_MESSAGE);
      await this.assertWriteAllowed(method, path, opts);
    }

    const url = new URL(ETSY_API_BASE + path);
    for (const [k, v] of Object.entries(opts.query ?? {})) {
      if (v !== undefined) url.searchParams.set(k, String(v));
    }

    let lastError: EtsyApiError | undefined;
    for (let attempt = 1; attempt <= MAX_TRIES; attempt++) {
      const headers: Record<string, string> = { "x-api-key": buildApiKeyHeader(), Accept: "application/json" };
      if (!opts.skipAuth) headers.Authorization = `Bearer ${await this.getAccessToken()}`;
      let body: BodyInit | undefined;
      if (opts.json !== undefined) {
        headers["Content-Type"] = "application/json";
        body = JSON.stringify(opts.json);
      } else if (opts.form) {
        body = opts.form;
      } else if (opts.urlencoded) {
        headers["Content-Type"] = "application/x-www-form-urlencoded";
        body = opts.urlencoded;
      }

      const doFetch = this.testOverrides?.fetch ?? fetch;
      const res = await doFetch(url, { method: opts.method ?? "GET", headers, body, cache: "no-store" });
      if (res.ok) {
        if (res.status === 204) return undefined as T;
        const text = await res.text();
        return (text ? JSON.parse(text) : undefined) as T;
      }

      let parsed: unknown;
      const text = await res.text().catch(() => "");
      try {
        parsed = text ? JSON.parse(text) : undefined;
      } catch {
        parsed = undefined;
      }
      lastError = new EtsyApiError(res.status, extractMessage(parsed, text.slice(0, 200) || res.statusText));

      // 429: istek islenmedi, her zaman tekrar denenebilir. 5xx: yalnizca idempotent
      // metotlarda tekrar dene; POST/PATCH tekrarlanirsa Etsy'de kopya ilan olusabilir.
      const idempotent = method === "GET" || method === "PUT" || method === "DELETE";
      const retryable = res.status === 429 || (res.status >= 500 && idempotent);
      if (!retryable || attempt === MAX_TRIES) break;
      const retryAfter = Number(res.headers.get("retry-after"));
      const delay = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 500 * 2 ** (attempt - 1);
      await sleep(Math.min(delay, 10_000));
    }
    throw lastError ?? new EtsyApiError(0, "Bilinmeyen Etsy hatası");
  }

  getMe() {
    return this.request<EtsyUser>("/users/me");
  }

  getShop() {
    return this.request<EtsyShop>(`/shops/${this.requireShopId()}`);
  }

  async getShopSections() {
    const r = await this.request<{ results?: EtsyShopSection[] }>(`/shops/${this.requireShopId()}/sections`);
    return r.results ?? [];
  }

  getShopListings(q: ListingsQuery) {
    return this.request<EtsyListingsPage>(`/shops/${this.requireShopId()}/listings`, {
      query: { state: q.state, limit: q.limit ?? 100, offset: q.offset ?? 0, includes: "Images" },
    });
  }

  getListing(listingId: number) {
    return this.request<EtsyShopListing>(`/listings/${listingId}`, { query: { includes: "Images" } });
  }

  createDraftListing(input: CreateDraftListingInput) {
    // TODO(verify): Etsy bu uc noktada application/x-www-form-urlencoded da kabul eder; JSON govdesi kullaniliyor.
    // legacy=false: islem suresi readiness_state_id (processing profile) ile verilir (Etsy migration dokumani).
    return this.request<EtsyShopListing>(`/shops/${this.requireShopId()}/listings`, {
      method: "POST",
      json: input,
      query: { legacy: "false" },
    });
  }

  updateListing(listingId: number, input: UpdateListingInput) {
    return this.request<EtsyShopListing>(`/shops/${this.requireShopId()}/listings/${listingId}`, {
      method: "PATCH",
      json: input,
      query: { legacy: "false" },
    });
  }

  async deleteListing(listingId: number) {
    await this.request<void>(`/listings/${listingId}`, { method: "DELETE" });
  }

  getListingInventory(listingId: number) {
    return this.request<EtsyListingInventory>(`/listings/${listingId}/inventory`);
  }

  updateListingInventory(listingId: number, input: UpdateInventoryInput) {
    return this.request<EtsyListingInventory>(`/listings/${listingId}/inventory`, { method: "PUT", json: input });
  }

  uploadListingImage(listingId: number, input: UploadImageInput) {
    const form = new FormData();
    const blob = new Blob([new Uint8Array(input.data)], { type: input.contentType ?? "application/octet-stream" });
    form.set("image", blob, input.filename);
    if (input.rank) form.set("rank", String(input.rank));
    if (input.altText) form.set("alt_text", input.altText); // TODO(verify): alt_text alani
    return this.request<EtsyListingImage>(`/shops/${this.requireShopId()}/listings/${listingId}/images`, {
      method: "POST",
      form,
    });
  }

  async deleteListingImage(listingId: number, imageId: number) {
    await this.request<void>(`/shops/${this.requireShopId()}/listings/${listingId}/images/${imageId}`, {
      method: "DELETE",
    });
  }

  async getShippingProfiles() {
    const r = await this.request<{ results: EtsyShippingProfile[] }>(`/shops/${this.requireShopId()}/shipping-profiles`);
    return r.results;
  }

  async getReturnPolicies() {
    const r = await this.request<{ results: EtsyReturnPolicy[] }>(`/shops/${this.requireShopId()}/policies/return`);
    return r.results;
  }

  async getReadinessStateDefinitions() {
    // TODO(verify): "processing profile" uc noktasi; guncel ad getShopReadinessStateDefinitions
    const r = await this.request<{ results: EtsyReadinessStateDefinition[] }>(
      `/shops/${this.requireShopId()}/readiness-state-definitions`,
    );
    return r.results;
  }

  async getProductionPartners() {
    const r = await this.request<{ results: EtsyProductionPartner[] }>(
      `/shops/${this.requireShopId()}/production-partners`,
    );
    return r.results;
  }

  async getSellerTaxonomyNodes() {
    const r = await this.request<{ results: EtsySellerTaxonomyNode[] }>("/seller-taxonomy/nodes");
    return r.results;
  }

  async getTaxonomyNodeProperties(taxonomyId: number) {
    const r = await this.request<{ results?: EtsyTaxonomyProperty[] }>(
      `/seller-taxonomy/nodes/${taxonomyId}/properties`,
    );
    return r.results ?? [];
  }

  async updateListingPersonalization(listingId: number, input: UpdatePersonalizationInput) {
    // Etsy: bu istek mevcut kisisellestirmeyi TAMAMEN degistirir. Parametre, coklu soru/yeni tip destegini bildirir.
    await this.request<void>(`/shops/${this.requireShopId()}/listings/${listingId}/personalization`, {
      method: "POST",
      json: input,
      query: { supports_multiple_personalization_questions: "true" },
    });
  }

  async updateListingProperty(listingId: number, propertyId: number, input: UpdateListingPropertyInput) {
    // TODO(verify): dizilerin urlencoded gosterimi (virgulle ayrilmis) Etsy dokumaninda acik degil.
    const body = new URLSearchParams();
    body.set("value_ids", input.value_ids.join(","));
    body.set("values", input.values.join(","));
    if (input.scale_id) body.set("scale_id", String(input.scale_id));
    await this.request<void>(`/shops/${this.requireShopId()}/listings/${listingId}/properties/${propertyId}`, {
      method: "PUT",
      urlencoded: body,
    });
  }

  getShopReceipts(q: ReceiptsQuery) {
    return this.request<EtsyReceiptsPage>(`/shops/${this.requireShopId()}/receipts`, {
      query: { min_created: q.minCreated, max_created: q.maxCreated, limit: q.limit ?? 100, offset: q.offset ?? 0 },
    });
  }
}

type TokenResponse = { access_token: string; refresh_token: string; expires_in: number };

function toTokens(r: TokenResponse): EtsyTokens {
  return {
    accessToken: r.access_token,
    refreshToken: r.refresh_token,
    expiresAt: new Date(Date.now() + r.expires_in * 1000),
  };
}

async function postToken(params: Record<string, string>): Promise<EtsyTokens> {
  const res = await fetch(ETSY_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: new URLSearchParams(params),
    cache: "no-store",
  });
  const text = await res.text();
  let body: unknown;
  try {
    body = text ? JSON.parse(text) : undefined;
  } catch {
    body = undefined;
  }
  if (!res.ok) throw new EtsyApiError(res.status, extractMessage(body, "Etsy token isteği başarısız"));
  return toTokens(body as TokenResponse);
}

export function refreshAccessToken(refreshToken: string): Promise<EtsyTokens> {
  return postToken({
    grant_type: "refresh_token",
    // TODO(verify): client_id icin Etsy yalnizca keystring bekler (shared secret eklenmez).
    client_id: process.env.ETSY_API_KEY ?? "",
    refresh_token: refreshToken,
  });
}

export function exchangeAuthorizationCode(args: {
  code: string;
  codeVerifier: string;
  redirectUri: string;
}): Promise<EtsyTokens> {
  return postToken({
    grant_type: "authorization_code",
    client_id: process.env.ETSY_API_KEY ?? "",
    redirect_uri: args.redirectUri,
    code: args.code,
    code_verifier: args.codeVerifier,
  });
}
