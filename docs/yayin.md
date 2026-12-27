# Yayına alma, yedekleme ve geri yükleme

Uygulama Vercel'de, veritabanı ve dosyalar Supabase'de, zamanlayıcı GitHub Actions'ta çalışır. Üçünün de ücretsiz planı yeterlidir.

## 1. Supabase

1. Yeni proje aç, bölge olarak Frankfurt seç, veritabanı parolasını sakla.
2. **Project Settings → Data API:** kapat. Uygulama bu yolu kullanmaz; göçler de o yolun tablo yetkisini kaldırır.
3. **Storage:** `ozel` adında kova aç, **Public** kapalı kalsın, dosya sınırı 50 MB olsun.
4. **Connect:** *Transaction pooler* adresi `DATABASE_URL`, *Session pooler* adresi `DIRECT_URL` olur.
5. **Database Settings → SSL:** kök sertifikayı indir; içeriği `DATABASE_CA` olur.
6. **API Keys:** gizli (secret) anahtar `SUPABASE_SECRET_KEY` olur.

## 2. Veritabanını hazırlama

Üretim ayarlarını depoya girmeyen `.env.yayin` dosyasına yaz, sonra bilgisayarından çalıştır:

```bash
node --env-file=.env.yayin node_modules/prisma/build/index.js migrate deploy
node --env-file=.env.yayin node_modules/tsx/dist/cli.mjs prisma/seed.ts   # demo verisi, yalnızca boş veritabanında
```

## 3. Vercel

1. GitHub deposunu içe aktar.
2. **Domains:** ikinci bir `….vercel.app` adresi ekle. Yüklenen oyunlar burada çalışır.
3. **Environment Variables**, yalnızca Production:

| Değişken | Değer |
| --- | --- |
| `DATABASE_URL`, `DATABASE_CA` | 1. adımdan |
| `DATABASE_POOL` | `5` |
| `APP_URL`, `GAME_URL` | Birinci ve ikinci adres, `https://` ile |
| `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `STORAGE_BUCKET` | 1. adımdan, kova `ozel` |
| `STUDENT_EMAIL_DOMAINS` | `ogr.balikesir.edu.tr` |
| `CRON_SECRET` | Rastgele, en az 32 karakter |
| `MAIL_TRANSPORT`, `MAIL_FROM`, `SMTP_*` | `smtp` ve e-posta hesabının uygulama parolası |

`DIRECT_URL` ve `DEMO_PASSWORD` Vercel'e konmaz.

## 4. Zamanlayıcı

GitHub deposunda **Settings → Secrets and variables → Actions:** `APP_URL` değişken, `CRON_SECRET` gizli değer olarak eklenir. İş akışı 10 dakikada bir çalışır.

## 5. Yayından sonra denetim

- Ana sayfa, giriş ve her demo rolü açılıyor mu?
- Kayıt e-postası geliyor mu?
- 5 MB'tan büyük oyun yüklenip tarayıcıda oynanıyor mu, indiriliyor mu?
- `/panel` oyun adresinde 404 veriyor mu?
- GitHub'da "Zamanlanmış işler" yeşil mi?

## Güncelleme ve geri dönüş

Şema değişikliği önce `migrate deploy` ile uygulanır, sonra kod yayınlanır. Yeni sürüm hatalıysa Vercel'de önceki yayına dönülür (**Instant Rollback**). Göçler eski kodu bozmayacak biçimde, ekleyerek yazılır.

## Yedekleme

```bash
npm run yedek                                                          # bilgisayardaki veri
node --env-file=.env.yayin node_modules/tsx/dist/cli.mjs scripts/yedek.ts   # yayındaki veri
```

`storage/yedek/<tarih>` klasörüne üç şey yazılır: veritabanı dökümü, dosyalar ve her birinin özeti. Komut ardından yedeği **geçici bir PostgreSQL'e gerçekten yükler**, her tablonun içeriğini kaynakla karşılaştırır ve tetikleyicilerin geri geldiğini dener.

Ücretsiz planda otomatik yedek olmadığı için etkinlik sürerken her gün, öteki zamanlarda haftada bir alınması önerilir. Yedekte kişisel veri vardır: şifreli diskte tutulur, saklama süresi dolunca silinir.

## Geri yükleme

1. Boş bir veritabanı aç. Çalışan veritabanının üstüne yükleme.
2. Dökümü yükle:

```bash
docker compose exec -T db pg_restore --no-owner --clean --if-exists -d "<boş veritabanının adresi>" < storage/yedek/<tarih>/veritabani.dump
```

3. `dosyalar` klasörünü depoya aynı adlarla kopyala.
4. `DATABASE_URL` değerini yeni veritabanına çevir ve uygulamayı yeniden yayınla.
