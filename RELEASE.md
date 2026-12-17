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
Bağlantı yenilenirse dal kapsamını tekrar kontrol edin. Eksik ayarda staging durur.
Diğer geçici önizlemeler yerel bir SQLite kopyası kullanır.
Yeni şemayı dağıtmadan önce yetkili bir terminalde ayrı staging bağlantısını doğrulayın.

```powershell
vercel.cmd env run --project jvs-etsy-tool -e preview --git-branch preview -- npm.cmd run db:migrate:staging
```

Komut yalnızca şemayı inceler. Bekleyen değişiklikleri inceledikten ve onay aldıktan
sonra aynı komutun sonuna ` -- --apply` ekleyin. Hatalı migration sonrasında
kısmi değişiklikleri incelemeden tekrar çalıştırmayın. Canlı verileri kopyalamayın.
Girişleri, ayarları, OAuth dönüş adreslerini ve test kayıtlarının kalıcılığını doğrulayın.

## Üretim

Staging kabulünden sonra `preview` → `main` pull request açın. Üretim dağıtımı
için ayrıca kullanıcı onayı alın. CI geçmeden ve görüşmeler çözülmeden birleştirmeyin.
Üretim şema değişiklikleri ayrı yedek, geri dönüş planı ve açık onay gerektirir.
Üretim için yalnızca Production kapsamlı `DATABASE_URL` ve `TURSO_AUTH_TOKEN` kullanın.
Birleştirme Vercel dağıtımını tetikler. Commit kimliğini, giriş sayfasını ve
sağlık durumunu kontrol edin. Sorun halinde son çalışan Production dağıtımına
Vercel üzerinden geri dönün. Bu işlem veritabanı değişikliklerini geri almaz.
Git geçmişini korumak için düzeltmeyi yeni bir pull request ile yayınlayın.
