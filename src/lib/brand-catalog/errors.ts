/** `key` bir i18n anahtaridir (brand.err.* / ctlg.err.*); eylem katmani ceviri yapar. */
export class CatalogError extends Error {
  constructor(
    readonly key: string,
    readonly params: Record<string, string | number> = {},
  ) {
    super(key);
    this.name = "CatalogError";
  }
}
