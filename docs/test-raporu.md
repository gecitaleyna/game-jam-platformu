# Test raporu

Bu dosyayı `npm run rapor` üretir; elle düzenlenmez.

Son çalıştırma: 27 Aralık 2026 03:15. 240 testin 240 tanesi geçti.

## Test katmanları

| Katman | Komut | Ne denenir? |
| --- | --- | --- |
| Birim ve entegrasyon | `npm test` | İş kuralları, yetki, doğrulama, eşzamanlılık ve dosya güvenliği; gerçek PostgreSQL üstünde |
| Uçtan uca | `npm run e2e` | Kayıttan kilitli başvuruya kadar bütün yol, QR yoklama, jüri, rol menüleri, WCAG A ve AA taraması, telefon görünümü; gerçek tarayıcıda |
| Canlı saldırı | `npm run guvenlik` | Yetki, CSRF, enjeksiyon, başlıklar, istek sınırı ([rapor](guvenlik-test-raporu.md)) |
| Yük | `npm run yuk` | Aynı anda 200 başvuru, oyun teslimi, sayfa hızı ([rapor](yuk-testi.md)) |
| Yedek | `npm run yedek` | Yedek geçici veritabanına yüklenir, her tablo karşılaştırılır |

## 26. maddedeki kabul testleri

| No | Beklenen davranış | Kanıt | Sonuç |
| --- | --- | --- | --- |
| 01 | Mükerrer başvuru engellenir | `application`: aynı anda gelen gönderimlerden yalnızca biri geçer; aynı öğrenci numarası iki hesaptan başvuramaz. | Geçti |
| 02 | Son kontenjan için eşzamanlı kabul kotayı aşmaz | `selection`: son yer için aynı anda yapılan kabullerden tam olarak biri geçer; kontenjanı veritabanı da korur. Ek olarak [yük testi](yuk-testi.md): tek yere aynı anda çok sayıda kabul. | Geçti |
| 03 | Önceki ret tanınır | `selection`: önceki etkinlikte reddedilen öğrenci numarasından tanınır. | Geçti |
| 04 | E-posta hatasında kabul kaydı korunur ve tekrar gönderilir | `selection`: parolasız adaya bir kez kullanılan etkinleştirme bağlantısı gider; e-posta hatası kabulü bozmaz. | Geçti |
| 05 | Geçici kimlik bilgisi yeniden kullanılamaz | `auth`: doğrulanmadan giriş yapılamaz; bağlantı bir kez çalışır; sıfırlama bağlantısı tek kullanımlıktır ve süresi dolar. | Geçti |
| 06 | Başkasının transkriptine erişim engellenir | `application`: başkasının transkripti okunamaz, etkinliğin organizatörü okuyabilir. | Geçti |
| 07 | Yetkisiz etkinliğe erişim engellenir | `security`: başka etkinliğin organizatörü başvuruya ve transkripte ulaşamaz. | Geçti |
| 08 | Süresi dolmuş QR reddedilir | `attendance`: eskiyen, uydurma, süresi dolan ve kapatılan kodu reddeder. | Geçti |
| 09 | Mükerrer yoklama reddedilir | `attendance`: geçerli kodu bir kez kabul eder; aynı anda gelen tekrarları reddeder. | Geçti |
| 10 | Yetersiz tasarımcıda tutarsız takım üretilmez | `jam`: yetersiz tasarımcıda hiçbir şey yazılmaz, eski ön izleme bozulmaz. | Geçti |
| 11 | Yarışma teması erken okunamaz | `jam`: saati gelmeden hiçbir yoldan okunamaz, gelince kendiliğinden açılır. | Geçti |
| 12 | Ayrılan üyenin yetkileri güncellenir | `jam`: etkinlikten çıkarılınca takım, görev ve rol erişimi birlikte kapanır. | Geçti |
| 13 | Süre sonrası teslim engellenir | `game`: PDF 26/13: süre dolunca teslim, düzenleme, görsel ve sürüm seçimi kapanır; veritabanı da reddeder. | Geçti |
| 14 | Başka jürinin puanı değiştirilemez | `jury`: PDF 26: jüri başka jürinin puanını göremez, değiştiremez. | Geçti |
| 15 | Hatalı ağırlıklar reddedilir | `jury`: PDF 26: hatalı ağırlık ve aralık reddedilir. | Geçti |
| 16 | Onaylı hakediş korunur | `camp`: onaylanan süreden hesaplar; tarife değişince onaylı tutar korunur. | Geçti |
| 17 | Süre düzeltmesi denetlenir | `camp`: düzeltmeyi eski değerleriyle kaydeder; kayıtsız değişikliği veritabanı da reddeder. | Geçti |
| 18 | Başka kişinin ücreti okunamaz | `camp`: kişi yalnızca kendi hakedişini görür ve kendi hakedişini onaylayamaz. | Geçti |
| 19 | Zararlı ve izinsiz dosya reddedilir | `security`: zararlı imza, makro ve program taşıyan dosyaları reddeder. | Geçti |
| 20 | Yeni görsel tema eskiyi etkilemez | `event`: kopya bağımsızdır: yeni temayı ve formu değiştirmek eskisini değiştirmez. | Geçti |
| 21 | GitHub kesintisinde sistem çalışır | `jam`: GitHub kapalıyken hata fırlatmaz. | Geçti |
| 22 | İptal edilen belge geçersizdir | `certificate`: verilen belge değişmez, silinmez; iptal geri alınmaz ve otomatik yenilenmez. | Geçti |
| 23 | HTML5 oyun yalıtılmıştır | `game`: oynatma imzası: süreli, değiştirilemez, yalnızca o sürümün dosyaları. Ek olarak [canlı saldırı raporu](guvenlik-test-raporu.md): panel ve API oyun adresinde açılmaz. | Geçti |
| 24 | Eşzamanlı oylar tutarlı kalır | `jury`: PDF 26: aynı anda gelen oylar tek oy olur; oy taşınabilir. | Geçti |

## Dosyalara göre

| Dosya | Test | Geçen |
| --- | --- | --- |
| application | 12 | 12 |
| attendance | 10 | 10 |
| auth | 9 | 9 |
| budget | 7 | 7 |
| camp | 15 | 15 |
| certificate | 11 | 11 |
| core | 9 | 9 |
| event | 10 | 10 |
| faculty | 3 | 3 |
| game | 16 | 16 |
| jam | 28 | 28 |
| jury | 16 | 16 |
| notify | 16 | 16 |
| privacy | 11 | 11 |
| report | 7 | 7 |
| security | 17 | 17 |
| selection | 20 | 20 |
| social | 17 | 17 |
| upload | 6 | 6 |
