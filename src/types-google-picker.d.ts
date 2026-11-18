// Google Picker / gapi icin en kucuk yerel tipler (yalnizca kullandigimiz kisim).
declare namespace google.picker {
  type DocumentObject = Record<string, unknown>;
  type ResponseObject = { action: string; docs?: DocumentObject[] };
  class DocsView {
    constructor(viewId?: string);
    setIncludeFolders(include: boolean): DocsView;
    setSelectFolderEnabled(enabled: boolean): DocsView;
    setMimeTypes(types: string): DocsView;
    setParent(id: string): DocsView;
  }
  class Picker {
    setVisible(visible: boolean): void;
  }
  class PickerBuilder {
    setAppId(id: string): PickerBuilder;
    setOAuthToken(token: string): PickerBuilder;
    setDeveloperKey(key: string): PickerBuilder;
    setLocale(locale: string): PickerBuilder;
    setTitle(title: string): PickerBuilder;
    setMaxItems(n: number): PickerBuilder;
    addView(view: DocsView): PickerBuilder;
    enableFeature(feature: string): PickerBuilder;
    setCallback(cb: (data: ResponseObject) => void): PickerBuilder;
    build(): Picker;
  }
  const ViewId: { DOCS: string };
  const Feature: { MULTISELECT_ENABLED: string };
}
declare const gapi: { load(api: string, cb: () => void): void };
