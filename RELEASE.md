# Geliştirme ve yayınlama

## Yerel geliştirme

Her görev için güncel `origin/preview` üzerinden ayrı bir dal ve çalışma dizini açın.
Her dizin kendi SQLite dosyasını ve bağımlılıklarını kullanır. Üretim ortamı dosyalarını kopyalamayın.

```powershell
git fetch origin
git worktree add -b feature/catalog ../jvs-catalog origin/preview
Set-Location ../jvs-catalog
npm.cmd ci
npm.cmd run db:deploy
```

Değişiklik özetini ve tahmini kullanımı paylaşın. Test onayından sonra sırasıyla
`npm run lint`, `npm run typecheck`, `npm test` ve `npm run build` çalıştırın.
Etsy testlerinde yalnızca sahte istemci kullanın. Anahtarları, veritabanlarını ve
yerel yapılandırmayı Git dışında tutun. Yalnızca ilgili dosyaları commit edin.

## Staging

Özellik dalından `preview` dalına pull request açın. GitHub Actions içindeki
`Etsy Tool CI` geçince birleştirin. Vercel Git dağıtımları yalnızca `preview` ve
`main` için açıktır. Önizlemeyi kendi alan adında kontrol edin.
Etsy yazma ve silme izinleri yalnızca Production ortamındaki `main` dalında açılır.
Canlı ilan yayınlama engeli ve sahiplik kontrolleri burada da geçerlidir.

Turso entegrasyonundaki `etsy-tool-preview` kaynağını Preview ortamında yalnızca
`preview` dalına `PREVIEW_TURSO_DATABASE_URL` ve `PREVIEW_TURSO_AUTH_TOKEN` ile bağlayın.
İki değişkeni de Vercel'de **Secret** olarak saklayın. Bağlantı yenilenirse
dal kapsamını ve Secret ayarını tekrar kontrol edin. Eksik ayarda staging durur.
Diğer geçici önizlemeler yerel bir SQLite kopyası kullanır.

### Staging şema değişiklikleri

Vercel Secret değerlerini yerel ortama indirmeyin. Turso'dan yalnızca
`etsy-tool-preview` için kısa süreli bir geçiş belirteci alın. Üretim bilgileri
bulunmayan yeni bir PowerShell oturumunda aşağıdaki komutlarla şemayı inceleyin.
URL ve belirteç komut geçmişine veya dosyaya yazılmaz.

```powershell
try {
  $url = Read-Host 'Staging libsql URL' -AsSecureString
  $token = Read-Host 'Staging Turso token' -AsSecureString
  $env:PREVIEW_TURSO_DATABASE_URL = [Net.NetworkCredential]::new('', $url).Password
  $env:PREVIEW_TURSO_AUTH_TOKEN = [Net.NetworkCredential]::new('', $token).Password
  node scripts/staging-migrate.mjs
} finally {
  Remove-Item Env:PREVIEW_TURSO_DATABASE_URL, Env:PREVIEW_TURSO_AUTH_TOKEN -ErrorAction SilentlyContinue
  Remove-Variable url, token -ErrorAction SilentlyContinue
}
```

Komut yalnızca şemayı inceler. Bekleyen değişiklikleri inceledikten ve onay aldıktan
sonra bloktaki Node komutunu `node scripts/staging-migrate.mjs --apply` olarak
değiştirip bloğu tekrar çalıştırın. Geçici belirteci işlem sonunda iptal edin.
Hatalı migration sonrasında
kısmi değişiklikleri incelemeden tekrar çalıştırmayın. Canlı verileri kopyalamayın.
Girişleri, ayarları, OAuth dönüş adreslerini ve test kayıtlarının kalıcılığını doğrulayın.

### Erişim anahtarı yenileme

Vercel'de yalnızca `etsy-tool-preview` kaynağını açın ve **Rotate Secret** ile
yenilemeyi başlatın. Secret türüne geçmek eski belirteci iptal etmez.
Entegrasyon güncellendikten sonra yukarıdaki iki değişkenin hâlâ Secret ve
yalnızca `preview` dalına bağlı olduğunu doğrulayın. Preview'ı tekrar dağıtın,
giriş ve veritabanı erişimini kontrol edin. Eski belirtecin geçerlilik süresinin
bittiğini sağlayıcıdan doğrulayın.

## Üretim

Staging kabulünden sonra `preview` → `main` pull request açın. Üretim dağıtımı
için ayrıca kullanıcı onayı alın. CI geçmeden ve görüşmeler çözülmeden birleştirmeyin.
Üretim şema değişiklikleri ayrı yedek, geri dönüş planı ve açık onay gerektirir.
Üretim için yalnızca Production kapsamlı `DATABASE_URL` ve `TURSO_AUTH_TOKEN` kullanın.
Birleştirme Vercel dağıtımını tetikler. Commit kimliğini, giriş sayfasını ve
sağlık durumunu kontrol edin. Sorun halinde son çalışan Production dağıtımına
Vercel üzerinden geri dönün. Bu işlem veritabanı değişikliklerini geri almaz.
Git geçmişini korumak için düzeltmeyi yeni bir pull request ile yayınlayın.
