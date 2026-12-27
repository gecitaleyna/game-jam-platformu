# API

Formlar Server Action ile çalışır. Aşağıdaki adresler dosya, dışa aktarma ve canlı ekranlar içindir.

## Ortak kurallar

- **Kimlik:** `__Host-oturum` çerezi. Çerez yoksa 401.
- **Yazma istekleri:** `Origin` başlığı sitenin kendi adresi olmalıdır, yoksa 403.
- **Yetki:** Rol, etkinlik ve sahiplik sunucuda denetlenir. Yetkisi olmayana kaydın varlığı söylenmez, 404 döner.
- **Hata biçimi:** `{ "message": "Kullanıcıya gösterilecek açıklama" }`

| Kod | Anlamı |
| --- | --- |
| 401 | Oturum yok ya da kapanmış |
| 403 | İstek kabul edilmedi |
| 404 | Kayıt yok ya da görme yetkin yok |
| 409 | Kural engeli: süre doldu, zaten var, kilitli |
| 422 | Geçersiz veri ya da dosya |
| 429 | Çok sık istek; `Retry-After` başlığına bak |
| 503 | Dosya deposuna ulaşılamıyor |

## Yükleme

Hepsi `POST` ve `multipart/form-data`; dosya alanının adı `dosya`.

| Adres | Alanlar | Sınır | Kim? |
| --- | --- | --- | --- |
| `/api/transkript` | `eventId` | PDF, 10 MB | Başvuru sahibi, gönderene kadar |
| `/api/materyal` | `trainingId`, `title` | 20 MB | Eğitimin eğitmeni, organizatör |
| `/api/oyun-surumu` | `teamId`, `notes`, `downloadUrl` | ZIP, 50 MB | Takım üyesi, süre dolana kadar |
| `/api/oyun-gorseli` | `hedef` (`cover`, `shot`), `id` | Görsel, 5 MB | Takım üyesi |
| `/api/takim-gorseli` | `hedef` (`logo`, `devlog`), `id` | Görsel, 5 MB | Takım üyesi |
| `/api/paylasim` | `eventId`, `caption`, `visibility`, `people`, `teams`, `albumId`, `videoUrl` | Toplam 30 MB | Etkinliktekiler |
| `/api/etkinlik-gorseli` | `eventId`, `slot` (`logo`, `cover`) | Görsel, 5 MB | Organizatör |
| `/api/sponsor-logo` | `sponsorId` | Görsel, 5 MB | Organizatör |

### Büyük dosya

3,5 MB'tan büyük dosya önce parçalara bölünür, sonra asıl form dosya yerine parça listesiyle gönderilir.

1. Her parça: `POST /api/parca?yukleme=<uuid>&sira=<0…>`, gövde ham baytlar.
2. Form: `parcalar` alanı, `[{ "id": "<uuid>", "name": "oyun.zip", "size": 9000000, "parts": 3 }]`

Parça yalnızca yükleyen kişinin formunda kullanılabilir. Tür ve içerik denetimi birleştirilen dosyada yapılır.

## Okuma ve indirme

| Adres | Yanıt | Kim? |
| --- | --- | --- |
| `GET /api/dosya/:id` | Transkript ya da materyal, indirme olarak | Sahibi, organizatör; materyalde etkinliktekiler |
| `GET /api/gorsel/:id` | Etkinlik ve sponsor görseli | Yayınlanmışsa herkes |
| `GET /api/takim-gorseli/:id` | Takım logosu, devlog görseli | Logo etkinliktekiler; devlog görseli takım alanına girebilenler |
| `GET /api/oyun-gorseli/:id` | Kapak ve ekran görüntüsü | Yayınlanmışsa herkes |
| `GET /api/oyun-surumu/:id` | Oyunun ZIP dosyası | Yayınlanmışsa herkes; önce takım, jüri, organizatör |
| `GET /api/paylasim/:id` | Fotoğraf ya da video, `Range` destekler | Paylaşımın kitlesi |
| `GET /api/belge/:id` | Belge, PDF | Sahibi, organizatör |
| `GET /api/belge-ornek/:eventId/:kind` | Şablon ön izlemesi, PDF | Organizatör |
| `GET /api/secim/:eventId` | Aday listesi, CSV | Organizatör |
| `GET /api/yoklama/:eventId` | Devam çizelgesi, CSV | Organizatör |
| `GET /api/hakedis/:eventId` | Ödeme raporu | Organizatör |
| `GET /api/butce/:eventId?bicim=pdf` | Maliyet raporu, PDF ya da CSV | Organizatör |
| `GET /api/istatistik?bicim=xlsx` | İstatistikler; `xlsx`, `csv`, `pdf` | Organizatör, yönetici |
| `GET /api/verilerim` | Kişinin bütün verisi, JSON | Yalnızca kendisi |

## Canlı ekranlar ve zamanlayıcı

| Adres | Yanıt | Kim? |
| --- | --- | --- |
| `GET /api/yoklama-kodu/:trainingId` | `{ open, count, size, path, secondsLeft }`; kod 30 saniyede bir değişir | Eğitimin eğitmeni, organizatör |
| `GET /api/duvar/:eventId` | Salon ekranının son paylaşımları | Organizatör |
| `POST /api/cron` | Zamanlanmış işleri yürütür | `Authorization: Bearer <CRON_SECRET>` |

## Oyun adresi

`GET <GAME_URL>/oyna/:bilet/:dosya` yalnızca oyun dosyası sunar. Bilet, ana sitede yetki denetiminden sonra üretilen, süreli ve tek sürüme bağlı imzadır. Bu adreste oturum, panel ve API yoktur.
