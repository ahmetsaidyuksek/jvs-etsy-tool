const en={
  title:"Existing files",scan:"Preview moves",move:"Move reviewed items",confirm:"Confirm move",cancel:"Cancel",
  hint:"Check folders and repair missing paths first. Review up to 24 linked items at a time. No files are moved during the scan.",
  note:"Only private items linked to this workspace can move. Folders move with their contents. Shared, external, conflicting and unverified items stay in place.",
  ready:"To move",skipped:"Needs review",current:"Already in place",next:"Next",prev:"Previous",
  moved:"Moved",failed:"Unverified or failed",again:"Scan this batch again before retrying.",empty:"No eligible items to move in this batch.",
  stale:"This plan changed. Preview the moves again.",error:"Could not verify the move. Check the connection and preview again.",
};
export const moveText={en,tr:{
  title:"Mevcut dosyalar",scan:"Taşıma önizlemesi",move:"İncelenen öğeleri taşı",confirm:"Taşımayı onayla",cancel:"İptal",
  hint:"Önce klasörleri kontrol edip eksikleri oluştur. Her adımda en fazla 24 bağlı öğe incelenir. Tarama sırasında dosyalar taşınmaz.",
  note:"Sadece bu çalışma alanına bağlı özel öğeler taşınır. Klasörler içeriğiyle taşınır. Paylaşılan, harici, çakışan ve doğrulanamayan öğeler yerinde kalır.",
  ready:"Taşınacak",skipped:"İncelenmeli",current:"Yerinde",next:"Sonraki",prev:"Önceki",
  moved:"Taşındı",failed:"Doğrulanamadı veya başarısız",again:"Tekrar denemeden önce bu grubu yeniden tara.",empty:"Bu grupta taşınabilecek öğe yok.",
  stale:"Plan değişti. Taşıma önizlemesini yenile.",error:"Taşıma doğrulanamadı. Bağlantıyı kontrol edip önizlemeyi yenile.",
},de:{
  title:"Vorhandene Dateien",scan:"Vorschau",move:"Geprüfte Elemente verschieben",confirm:"Verschieben bestätigen",cancel:"Abbrechen",
  hint:"Zuerst fehlende Ordner anlegen. Pro Schritt werden bis zu 24 verknüpfte Elemente geprüft. Dabei werden keine Dateien verschoben.",
  note:"Nur verknüpfte private Elemente dieses Arbeitsbereichs werden verschoben. Ordner werden mit ihrem Inhalt verschoben. Freigegebene, externe, mehrdeutige und ungeprüfte Elemente bleiben unverändert.",
  ready:"Zu verschieben",skipped:"Prüfung nötig",current:"Bereits am Ziel",next:"Weiter",prev:"Zurück",
  moved:"Verschoben",failed:"Unbestätigt oder fehlgeschlagen",again:"Vor dem nächsten Versuch erneut prüfen.",empty:"Keine verschiebbaren Elemente in diesem Schritt.",
  stale:"Der Plan wurde geändert. Vorschau erneut öffnen.",error:"Vorgang nicht bestätigt. Verbindung prüfen und Vorschau erneut öffnen.",
}} satisfies Record<string,Record<keyof typeof en,string>>;
