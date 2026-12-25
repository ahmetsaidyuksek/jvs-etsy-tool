import "server-only";
import type {
  CreateDraftListingInput,
  EtsyListingPersonalization,
  EtsyListingVideo,
  EtsyListingInventory,
  EtsyListingImage,
  EtsyListingState,
  ListingTranslationInput,
  EtsyListingsPage,
  EtsyActiveListingsPage,
  EtsyProductionPartner,
  EtsyReadinessStateDefinition,
  EtsyReceiptFull,
  EtsyReceiptLite,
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
  UpdateVariationImagesInput,
} from "./types";
import { EtsyApiError, parseEtsyErrorBody } from "./errors";
import { DailyLimitError, etsyRateLimiter, type RateLimiter } from "./rate-limit";
import { req, type EtsyRequestSpec } from "./requests";
import { toUrlSearchParams } from "./encode";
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

export { EtsyApiError };

/** Bagli bir Etsy hesabi yokken firlatilir. */
export class EtsyNotConnectedError extends Error {
  constructor(message = "Etsy account is not connected. Connect to Etsy from the Settings page.") {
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

export type ListingsQuery = { state: EtsyListingState; limit?: number; offset?: number; includeImages?: boolean };
/** Etsy acik ilan aramasi (GET /listings/active; yalnizca API anahtari). Fiyatlar birim (USD), sent degil. */
export type ActiveSearchQuery = {
  keywords: string;
  limit?: number;
  offset?: number;
  sortOn?: "score" | "created" | "price" | "updated";
  sortOrder?: "asc" | "desc";
  minPrice?: number;
  maxPrice?: number;
};

export type UploadImageInput = { data: Buffer; filename: string; contentType?: string; rank?: number; altText?: string };
export type UploadVideoInput = { data: Buffer; filename: string; contentType?: string };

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
  getListingImages(listingId: number): Promise<EtsyListingImage[]>;
  /** POST .../listings/{id}/variation-images (yazma; yalnizca uygulama ilani; mevcut varyasyon gorsellerini degistirir) */
  updateVariationImages(listingId: number, input: UpdateVariationImagesInput): Promise<void>;
  /** PUT .../listings/{id}/translations/{language} (yazma; yalnizca uygulama ilani). Etsy 404 verirse (ceviri yok) createListingTranslation kullanilir. */
  updateListingTranslation(listingId: number, language: string, input: ListingTranslationInput): Promise<void>;
  /** POST .../listings/{id}/translations/{language} (yazma; yalnizca uygulama ilani) */
  createListingTranslation(listingId: number, language: string, input: ListingTranslationInput): Promise<void>;
  getListingVideos(listingId: number): Promise<EtsyListingVideo[]>;
  getListingPersonalization(listingId: number): Promise<EtsyListingPersonalization>;
  /** POST /shops/{shop}/sections (yazma). Donus: olusan bolum. */
  createShopSection(title: string): Promise<EtsyShopSection>;
  uploadListingVideo(listingId: number, input: UploadVideoInput): Promise<EtsyListingVideo>;
  deleteListingVideo(listingId: number, videoId: number): Promise<void>;
  deleteListingPersonalization(listingId: number): Promise<void>;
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
  /** GET /listings/active: Etsy genel aramasi (salt okunur; magazaya dokunmaz). Nis bulucu icin. */
  searchActiveListings(q: ActiveSearchQuery): Promise<EtsyActiveListingsPage>;
  /** GET /shops/{shop}/receipts (YALNIZCA OKUMA; bildirim icin yeni siparis sayisi). Alici bilgisi saklanmaz. */
  getRecentReceipts(minCreated: number, limit?: number): Promise<EtsyReceiptLite[]>;
  /** GET /shops/{shop}/receipts (YALNIZCA OKUMA; satis sayfasi). Sayfali; alici bilgisi saklanmaz. */
  getReceiptsPage(minCreated: number, maxCreated: number, offset: number, limit?: number): Promise<{ count: number; results: EtsyReceiptFull[] }>;
}

const MAX_TRIES = 5;
const MAX_RETRY_WAIT_MS = 30_000;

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

export function extractMessage(body: unknown, fallback: string): string {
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
  rateLimiter?: RateLimiter;
};

export function maskBuyer(name: unknown, email: unknown) {
  const initial = (value: unknown) => typeof value === "string" ? value.trim().match(/^\p{L}/u)?.[0] : null;
  const first = initial(name);
  const contact = initial(email);
  if (!first && !contact) return null;
  return [first && first + "•••", contact && contact + "•••@•••"].filter(Boolean).join(" · ");
}

export class RealEtsyApi implements EtsyApi {
  private readonly testOverrides: EtsyTestOverrides | undefined;

  constructor(
    private readonly store: EtsyTokenStore,
    private readonly shopId: string | null,
    testOverrides?: EtsyTestOverrides,
  ) {
    this.testOverrides = process.env.NODE_TEST_CONTEXT && testOverrides?.fetch && testOverrides.fetch !== globalThis.fetch
      ? testOverrides : undefined;
  }

  private requireShopId(): string {
    if (!this.shopId) throw new EtsyNotConnectedError("Etsy shop details missing. Reconnect your account.");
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
      throw new EtsyApiError(403, ETSY_PUBLISH_BLOCKED_MESSAGE, { source: "local" });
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

  private tokenLoad: Promise<string> | null = null;

  private getAccessToken(): Promise<string> {
    if (this.tokenLoad) return this.tokenLoad;
    this.tokenLoad = (async () => {
      let tokens = await this.store.load();
      if (tokens.expiresAt.getTime() - Date.now() < 60_000) {
        tokens = await refreshAccessToken(tokens.refreshToken);
        await this.store.save(tokens);
      }
      return tokens.accessToken;
    })().finally(() => { this.tokenLoad = null; });
    return this.tokenLoad;
  }

  private async request<T>(path: string, opts: RequestOptions = {}): Promise<T> {
    // SALT-OKUNUR KILIT: magazaya yazan hicbir istek (POST/PUT/PATCH/DELETE) gonderilmez.
    // Bkz. write-guard.ts. Bu kontrol fetch'ten ONCE yapilir; istek agdan hic cikmaz.
    const method = (opts.method ?? "GET").toUpperCase();
    if (method !== "GET") {
      const writesEnabled: boolean = this.testOverrides?.writesEnabled ?? ETSY_WRITES_ENABLED;
      if (!writesEnabled) throw new EtsyApiError(403, ETSY_WRITES_DISABLED_MESSAGE, { source: "local" });
      await this.assertWriteAllowed(method, path, opts);
    }

    const url = new URL(ETSY_API_BASE + path);
    for (const [k, v] of Object.entries(opts.query ?? {})) {
      if (v !== undefined) url.searchParams.set(k, String(v));
    }

    const limiter = this.testOverrides?.rateLimiter ?? etsyRateLimiter;
    let lastError: EtsyApiError | undefined;
    for (let attempt = 1; attempt <= MAX_TRIES; attempt++) {
      try {
        await limiter.acquire();
      } catch (err) {
        if (err instanceof DailyLimitError) throw new EtsyApiError(429, err.message, { source: "local" });
        throw err;
      }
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
      const res = await doFetch(url, {
        method: opts.method ?? "GET",
        headers,
        body,
        cache: "no-store",
        signal: AbortSignal.timeout(opts.form ? 300_000 : 60_000),
      });
      limiter.noteResponse(res.headers);
      if (res.ok) {
        if (res.status === 204) return undefined as T;
        const text = await res.text();
        return (text ? JSON.parse(text) : undefined) as T;
      }

      const text = await res.text().catch(() => "");
      const parsed = parseEtsyErrorBody(text, res.statusText);
      const retryAfter = Number(res.headers.get("retry-after"));
      const retryAfterSec = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : undefined;
      lastError = new EtsyApiError(res.status, parsed.message, { details: parsed.details, retryAfterSec });

      // 429: istek islenmedi, her zaman tekrar denenebilir (retry-after kadar bekle). 5xx: yalnizca idempotent
      // metotlarda tekrar dene; POST/PATCH tekrarlanirsa Etsy'de kopya olusabilir.
      const idempotent = method === "GET" || method === "PUT" || method === "DELETE";
      const retryable = res.status === 429 || (res.status >= 500 && idempotent);
      if (!retryable || attempt === MAX_TRIES) break;
      const delay = retryAfterSec ? retryAfterSec * 1000 : 500 * 2 ** (attempt - 1);
      limiter.pauseFor(Math.min(delay, MAX_RETRY_WAIT_MS));
    }
    throw lastError ?? new EtsyApiError(0, "Unknown Etsy error");
  }

  /** Bir istek tanimini (requests.ts) gonderir; govde bicimine gore kodlar. */
  private send<T>(spec: EtsyRequestSpec, file?: { data: Buffer }): Promise<T> {
    const opts: RequestOptions = { method: spec.method, query: spec.query };
    if (spec.body.kind === "json") opts.json = spec.body.json;
    else if (spec.body.kind === "form") opts.urlencoded = toUrlSearchParams(spec.body.fields);
    else if (spec.body.kind === "multipart") {
      if (!file) throw new Error("Missing file data.");
      const form = new FormData();
      for (const [k, v] of Object.entries(spec.body.fields)) form.set(k, v);
      const blob = new Blob([new Uint8Array(file.data)], { type: spec.body.file.contentType });
      form.set(spec.body.file.field, blob, spec.body.file.filename);
      opts.form = form;
    }
    return this.request<T>(spec.path, opts);
  }

  getMe() {
    return this.request<EtsyUser>("/users/me");
  }

  async getShop() {
    const shop = await this.request<EtsyShop>(`/shops/${this.requireShopId()}`);
    this.checkShop(shop);
    return shop;
  }

  async getShopSections() {
    const r = await this.request<{ count?: number; results?: EtsyShopSection[] }>(`/shops/${this.requireShopId()}/sections`);
    if (!Array.isArray(r.results) || (r.count != null && r.count !== r.results.length)) {
      throw new Error("Incomplete Etsy section response");
    }
    return r.results;
  }

  private checkShop(row: { shop_id?: number }) {
    if (row.shop_id != null && String(row.shop_id) !== this.requireShopId()) {
      throw new Error("Etsy returned data for another shop. Check the selected shop and reconnect.");
    }
  }

  async getShopListings(q: ListingsQuery) {
    const page = await this.request<EtsyListingsPage>(`/shops/${this.requireShopId()}/listings`, {
      query: { state: q.state, limit: q.limit ?? 100, offset: q.offset ?? 0, includes: q.includeImages===false?undefined:"Images" },
    });
    for (const listing of page.results) this.checkShop(listing);
    return page;
  }

  async getListing(listingId: number) {
    const listing = await this.request<EtsyShopListing>(`/listings/${listingId}`, { query: { includes: "Images" } });
    this.checkShop(listing);
    return listing;
  }

  async createDraftListing(input: CreateDraftListingInput) {
    const listing = await this.send<EtsyShopListing>(req.createDraftListing(this.requireShopId(), input));
    this.checkShop(listing);
    return listing;
  }

  async updateListing(listingId: number, input: UpdateListingInput) {
    return this.send<EtsyShopListing>(req.updateListing(this.requireShopId(), listingId, input));
  }

  async deleteListing(listingId: number) {
    await this.send<void>(req.deleteListing(listingId));
  }

  getListingInventory(listingId: number) {
    return this.send<EtsyListingInventory>(req.getListingInventory(listingId));
  }

  updateListingInventory(listingId: number, input: UpdateInventoryInput) {
    return this.send<EtsyListingInventory>(req.updateListingInventory(listingId, input));
  }

  uploadListingImage(listingId: number, input: UploadImageInput) {
    return this.send<EtsyListingImage>(
      req.uploadListingImage(this.requireShopId(), listingId, {
        filename: input.filename,
        contentType: input.contentType ?? "application/octet-stream",
        size: input.data.byteLength,
        rank: input.rank,
        altText: input.altText,
      }),
      { data: input.data },
    );
  }

  async deleteListingImage(listingId: number, imageId: number) {
    await this.send<void>(req.deleteListingImage(this.requireShopId(), listingId, imageId));
  }

  async updateVariationImages(listingId: number, input: UpdateVariationImagesInput) {
    await this.send<unknown>(req.updateVariationImages(this.requireShopId(), listingId, input));
  }

  async updateListingTranslation(listingId: number, language: string, input: ListingTranslationInput) {
    await this.send<unknown>(req.updateListingTranslation(this.requireShopId(), listingId, language, input));
  }

  async createListingTranslation(listingId: number, language: string, input: ListingTranslationInput) {
    await this.send<unknown>(req.createListingTranslation(this.requireShopId(), listingId, language, input));
  }

  async getListingImages(listingId: number) {
    const r = await this.send<{ results?: EtsyListingImage[] }>(req.getListingImages(listingId));
    return r.results ?? [];
  }

  async getListingVideos(listingId: number) {
    const r = await this.send<{ results?: EtsyListingVideo[] }>(req.getListingVideos(listingId));
    return r.results ?? [];
  }

  async getListingPersonalization(listingId: number) {
    const r = await this.send<EtsyListingPersonalization | undefined>(req.getListingPersonalization(listingId));
    return r ?? { personalization_questions: [] };
  }

  createShopSection(title: string) {
    return this.send<EtsyShopSection>(req.createShopSection(this.requireShopId(), title));
  }

  uploadListingVideo(listingId: number, input: UploadVideoInput) {
    return this.send<EtsyListingVideo>(
      req.uploadListingVideo(this.requireShopId(), listingId, {
        filename: input.filename,
        contentType: input.contentType ?? "video/mp4",
        size: input.data.byteLength,
      }),
      { data: input.data },
    );
  }

  async deleteListingVideo(listingId: number, videoId: number) {
    await this.send<void>(req.deleteListingVideo(this.requireShopId(), listingId, videoId));
  }

  async deleteListingPersonalization(listingId: number) {
    await this.send<void>(req.deleteListingPersonalization(this.requireShopId(), listingId));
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
    const r = await this.request<{ results: EtsySellerTaxonomyNode[] }>("/seller-taxonomy/nodes", { skipAuth: true });
    return r.results;
  }

  async getTaxonomyNodeProperties(taxonomyId: number) {
    const r = await this.request<{ results?: EtsyTaxonomyProperty[] }>(
      `/seller-taxonomy/nodes/${taxonomyId}/properties`,
    );
    return r.results ?? [];
  }

  async updateListingPersonalization(listingId: number, input: UpdatePersonalizationInput) {
    // Etsy: bu istek mevcut kisisellestirmeyi TAMAMEN degistirir.
    await this.send<void>(req.updateListingPersonalization(this.requireShopId(), listingId, input));
  }

  async updateListingProperty(listingId: number, propertyId: number, input: UpdateListingPropertyInput) {
    await this.send<void>(req.updateListingProperty(this.requireShopId(), listingId, propertyId, input));
  }

  async getRecentReceipts(minCreated: number, limit = 50) {
    const r = await this.request<{ results?: EtsyReceiptLite[] }>(`/shops/${this.requireShopId()}/receipts`, {
      query: { min_created: Math.max(0, Math.floor(minCreated)), limit: Math.min(Math.max(limit, 1), 100), sort_on: "created", sort_order: "asc" },
    });
    return r.results ?? [];
  }

  // Keep receipt details transient. Only a masked initial crosses this method.
  async getMaskedBuyer(receiptId: string) {
    if (!/^[1-9][0-9]{0,18}$/.test(receiptId)) throw new Error("Invalid receipt");
    const row = await this.request<{ receipt_id: number; shop_id?: number; name?: string; buyer_email?: string }>(
      `/shops/${this.requireShopId()}/receipts/${receiptId}`,
    );
    this.checkShop(row);
    if (String(row.receipt_id) !== receiptId) throw new Error("Invalid receipt");
    return maskBuyer(row.name, row.buyer_email);
  }

  async getReceiptsPage(minCreated: number, maxCreated: number, offset: number, limit = 100) {
    const r = await this.request<{ count?: number; results?: EtsyReceiptFull[] }>(`/shops/${this.requireShopId()}/receipts`, {
      query: {
        min_created: Math.max(0, Math.floor(minCreated)),
        max_created: Math.max(0, Math.floor(maxCreated)),
        limit: Math.min(Math.max(limit, 1), 100),
        offset: Math.max(0, offset),
        sort_on: "created",
        sort_order: "asc",
      },
    });
    for (const receipt of r.results ?? []) this.checkShop(receipt);
    return { count: r.count ?? 0, results: r.results ?? [] };
  }

  searchActiveListings(q: ActiveSearchQuery) {
    // Yalnizca API anahtari ile (kullanici jetonu gerekmez); GET oldugu icin yazma kilidi devrede kalir.
    return this.request<EtsyActiveListingsPage>("/listings/active", {
      skipAuth: true,
      query: {
        keywords: q.keywords,
        limit: Math.min(Math.max(q.limit ?? 100, 1), 100),
        offset: q.offset ?? 0,
        sort_on: q.sortOn ?? "score",
        sort_order: q.sortOrder ?? "desc",
        min_price: q.minPrice,
        max_price: q.maxPrice,
        currency: "USD",
        is_safe: "true",
      },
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
  if (!res.ok) throw new EtsyApiError(res.status, extractMessage(body, "Etsy token request failed"));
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
