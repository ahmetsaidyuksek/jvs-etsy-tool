const en={
  check:"Check folders",fix:"Create missing folders",rename:"Update shop names",both:"Create folders & update names",
  unchecked:"Not checked",ready:"Ready",missing:"Missing",conflict:"Check manually",renamed:"Name changed",
  confirm:"Apply the changes shown above? Existing files stay in place. Conflicting folders will be skipped.",
  failed:"Could not complete the check. Verify the connection and check again.",stale:"The folder structure has changed. Check again first.",
  note:"New shops get their own folders automatically. Expand any folder to inspect its contents.",
  cancel:"Cancel",apply:"Confirm",pending:"Checking folders…",open:"Open in Drive",changed:"Folders updated.",
  issues:"Check duplicate folders or folders with an unknown owner in Drive. No files will be merged.",
};
export const treeText={en,tr:{
  check:"Klasörleri kontrol et",fix:"Eksik klasörleri oluştur",rename:"Mağaza adlarını güncelle",both:"Klasörleri oluştur ve adları güncelle",
  unchecked:"Kontrol edilmedi",ready:"Hazır",missing:"Eksik",conflict:"Elle kontrol et",renamed:"Ad değişti",
  confirm:"Yukarıdaki değişiklikler uygulansın mı? Mevcut dosyalar yerinde kalır. Çakışan klasörler atlanır.",
  failed:"İşlem tamamlanamadı. Bağlantıyı doğrulayıp yeniden kontrol et.",stale:"Klasör yapısı değişti. Önce yeniden kontrol et.",
  note:"Yeni mağazaların klasörleri otomatik oluşturulur. İçeriği görmek için klasörleri genişlet.",
  cancel:"İptal",apply:"Onayla",pending:"Klasörler kontrol ediliyor…",open:"Drive’da aç",changed:"Klasörler güncellendi.",
  issues:"Aynı adlı veya sahibi belirsiz klasörleri Drive’da kontrol et. Dosyalar birleştirilmeyecek.",
},de:{
  check:"Ordner prüfen",fix:"Fehlende Ordner erstellen",rename:"Shopnamen aktualisieren",both:"Ordner erstellen und Namen aktualisieren",
  unchecked:"Ungeprüft",ready:"Bereit",missing:"Fehlt",conflict:"Manuell prüfen",renamed:"Name geändert",
  confirm:"Änderungen anwenden? Dateien bleiben an ihrem Ort. Konflikte werden übersprungen.",
  failed:"Vorgang fehlgeschlagen. Verbindung prüfen und erneut versuchen.",stale:"Die Ordnerstruktur hat sich geändert. Bitte erneut prüfen.",
  note:"Ordner für neue Shops werden automatisch erstellt. Ordner aufklappen, um den Inhalt zu sehen.",
  cancel:"Abbrechen",apply:"Bestätigen",pending:"Ordner werden geprüft…",open:"In Drive öffnen",changed:"Ordner aktualisiert.",
  issues:"Doppelte oder nicht zugeordnete Ordner in Drive prüfen. Es werden keine Dateien zusammengeführt.",
}} satisfies Record<string,Record<keyof typeof en,string>>;
