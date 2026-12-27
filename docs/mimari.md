# Mimari

## Genel görünüm

```mermaid
flowchart LR
  T[Tarayıcı] -->|HTTPS| P[proxy.ts<br/>güvenlik başlıkları, istek sınırı]
  P --> S[Sayfalar ve Server Action'lar]
  P --> A[API adresleri<br/>dosya, dışa aktarma, QR]
  S --> M[İş kuralları<br/>src/modules]
  A --> M
  M --> V[(PostgreSQL)]
  M --> D[(Özel dosya deposu)]
  M -->|aynı işlemde| K[E-posta kuyruğu]
  Z[Zamanlayıcı] -->|gizli anahtar| A
  K -->|sonradan| E[E-posta sunucusu]
  T -.->|ayrı adres, oturumsuz| O[Yüklenen oyunlar]
  O --> D
```

Tek uygulama, içinde ayrı modüller (modüler monolit). Tek kişinin geliştirdiği ve tek veritabanını paylaşan bir sistemde ayrı servisler; dağıtık işlem, ağ hatası ve ayrı yayın yükü getirirdi. Kontenjan ve oylama gibi işler tek veritabanı işleminde bitmek zorundadır.

## Katmanlar

| Katman | Klasör | Kural |
| --- | --- | --- |
| Arayüz | `src/app`, `src/ui` | Veriyi gösterir, form gönderir. İş kuralı içermez. |
| Giriş noktası | `modules/*/actions.ts`, `src/app/api` | Gelen veriyi Zod ile doğrular, oturumu okur, servisi çağırır. |
| İş kuralı | `src/modules/*` | Yetkiyi ve kuralı denetler, veritabanı işlemini yürütür. HTTP'den haberi yoktur, bu yüzden doğrudan test edilir. |
| Ortak altyapı | `src/server` | Oturum, yetki, hata, dosya deposu, e-posta, denetim kaydı. |
| Veri | `prisma` | Şema, göçler, kısıtlar ve tetikleyiciler. |

Modüller: `application`, `selection`, `camp`, `jam`, `game`, `jury`, `social`, `notify`, `certificate`, `finance`, `logistics`, `report`, `event`, `faculty`, `auth`, `user`, `privacy`, `security`.

## Bir isteğin yolu

Örnek: aday başvurusunu gönderir.

1. `proxy.ts` istek sınırına bakar ve güvenlik başlıklarını ekler.
2. `submitAction` oturumu okur, `submitApplication` servisini çağırır.
3. Servis bir veritabanı işlemi açar ve başvuru satırını kilitler. Durum, tarih ve alanlar kilit altındayken denetlenir.
4. Başvuru kilitlenir, değişmez kopyası alınır, onay e-postası ve denetim kaydı **aynı işlemde** yazılır.
5. İşlem biter, yanıt döner; e-posta yanıttan sonra gönderilir. Gönderilemezse kayıt durur ve yeniden denenir.

## Önemli kararlar

| Karar | Neden? | Bedeli |
| --- | --- | --- |
| **Next.js, tek kod tabanı** | Sayfa, form ve API aynı tiplerle yazılır; sunucuda üretilen sayfa hızlı açılır ve gizli veri tarayıcıya gitmez | Çatının kurallarına bağlılık |
| **PostgreSQL** | Etkinlik, başvuru ve puan ilişkisel veridir; işlem, satır kilidi, CHECK ve tetikleyici gerekir | Yönetilen bir sunucu ister |
| **Prisma** | Tipli sorgu, sürümlü göç; SQL enjeksiyonunu yapısı gereği önler | Kısıt ve tetikleyiciler elle SQL yazılır |
| **Server Action + az sayıda API adresi** | Formlar JavaScript yüklenmeden de çalışır, CSRF denetimi hazırdır. API yalnızca dosya, dışa aktarma ve QR gibi form olmayan işlerdedir | Dışarıya açık genel bir API yok |
| **Oturum veritabanında, JWT değil** | Hesap kapatılınca, rol alınınca ya da parola değişince oturum anında biter | Her istekte bir sorgu |
| **Kural iki yerde** | Uygulama anlaşılır ileti verir, veritabanı eşzamanlı istekte ve kod hatasında son sözü söyler | Aynı kural iki kez yazılır |
| **E-posta kuyruğu veritabanında** | Kabul kaydı ile e-posta birlikte yazılır ya da birlikte geri alınır; e-posta sunucusunun kesintisi işi bozmaz | Zamanlayıcı ister |
| **Yüklenen oyun ayrı adreste** | Oyun başkasının kodudur; oturumu ve verileri göremez | İkinci bir alan adı |
| **Dosyalar parça parça yüklenir** | Sunucusuz barındırmada istek gövdesi 4,5 MB'ı aşamaz; aynı kod bilgisayarda da çalışır ve denenir | Büyük dosya depoya iki kez yazılır |
| **Sade CSS, hazır bileşen kitaplığı yok** | Özgün tasarım, küçük paket; açık, koyu ve etkinliğe özel tema aynı değişkenlerden gelir | Bileşenler elle yazıldı |

## Eşzamanlılık

Aynı satırı değiştirecek iki istek, satır kilidiyle sıraya girer (`SELECT … FOR UPDATE`, etkinlik için `lockEvent`). Mükerrer kaydı benzersiz anahtarlar, kontenjanı ve ekipman sayısını tetikleyiciler engeller. Kuyruktan e-posta alırken `SKIP LOCKED` kullanılır; iki süreç aynı iletiyi göndermez. Kalabalıkta istek düşmez, boş veritabanı bağlantısını 20 saniyeye kadar bekler; aynı anda gelen isteklerin e-postalarını tek gönderici sırayla yollar. Sonuçlar: [yük testi](yuk-testi.md).

## Ayarlanabilirlik

Kontenjan, tarih, başvuru alanı, seçim ölçütü, takım kuralı, devam eşiği, yaratıcı girdi türü, ücret tarifesi, jüri ölçütü, ödül, belge koşulu, e-posta metni ve görsel tema etkinliğin kendi satırlarındadır. Yeni yılın etkinliği eskisinden kopyalanır; kopya bağımsızdır, eskisini değiştirmez.

## Ortamlar

| | Geliştirme | Test | Üretim |
| --- | --- | --- | --- |
| Veritabanı | Docker, `gamejam` | `gamejam_test`; uçtan uca ve yük testinde her koşuda sıfırdan | Yönetilen PostgreSQL |
| Dosyalar | `storage/private` | `storage/test` ya da bellek | Herkese kapalı kova |
| E-posta | Klasöre yazılır | Klasöre yazılır | SMTP |

Ortam değişkenleri ilk kullanımda doğrulanır; eksik ayarla uygulama çalışmaz ([env.ts](../src/server/env.ts)).

## Dış servis kesilirse

| Servis | Ne olur? |
| --- | --- |
| E-posta | İleti kuyrukta kalır, artan aralıklarla 6 kez denenir; organizatör panelden yeniden gönderir |
| GitHub | Kısa sürede vazgeçilir, takım sayfası depo bilgisi olmadan açılır |
| Dosya deposu | İstek 30 saniyede kesilir, bir kez daha denenir, "biraz sonra dene" iletisi verilir; kayıt yazılmaz |
| 3B desteği | Çizim arka planı ve bütün bilgiler kalır |
