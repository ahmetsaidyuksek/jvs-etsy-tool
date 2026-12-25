const en={
  edit:"Edit folder",name:"Folder name",rename:"Rename",choose:"Choose existing folder",reset:"Use default",save:"Save changes",
  help:"Choose a private folder within this area. New uploads will use it. Existing files stay where they are.",
  invalid:"Choose a private folder in this area that is not used by another feature, or enter a unique name.",
  resetHint:"Restore the default folder for this feature. Previously linked files will stay accessible.",
  needParent:"Create the missing parent folders first.",note:"Check the structure or edit a destination with the pencil icon.",
};
export const folderText={en,tr:{
  edit:"Klasörü düzenle",name:"Klasör adı",rename:"Yeniden adlandır",choose:"Mevcut klasörü seç",reset:"Varsayılana dön",save:"Değişiklikleri kaydet",
  help:"Bu alandan özel bir klasör seç. Yeni yüklemeler buraya kaydedilir. Mevcut dosyalar yerinde kalır.",
  invalid:"Bu alanda başka bir özellik tarafından kullanılmayan özel bir klasör seç veya benzersiz bir ad gir.",
  resetHint:"Bu özellik için varsayılan klasöre dön. Önceden bağlanan dosyalara erişim korunur.",
  needParent:"Önce eksik üst klasörleri oluştur.",note:"Klasör yapısını kontrol et veya kalem simgesiyle hedef klasörü düzenle.",
},de:{
  edit:"Ordner bearbeiten",name:"Ordnername",rename:"Umbenennen",choose:"Vorhandenen Ordner wählen",reset:"Standard verwenden",save:"Änderungen speichern",
  help:"Wählen Sie einen privaten Ordner in diesem Bereich. Neue Dateien werden dort gespeichert. Vorhandene Dateien bleiben an ihrem Ort.",
  invalid:"Wählen Sie einen ungenutzten privaten Ordner in diesem Bereich oder geben Sie einen eindeutigen Namen ein.",
  resetHint:"Den Standardordner wiederherstellen. Bisher verknüpfte Dateien bleiben zugänglich.",
  needParent:"Erstellen Sie zuerst die übergeordneten Ordner.",note:"Prüfen Sie die Struktur oder ändern Sie einen Zielordner mit dem Stiftsymbol.",
}} satisfies Record<string,Record<keyof typeof en,string>>;
