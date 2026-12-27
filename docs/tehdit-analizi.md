# Tehdit analizi

Yöntem: korunacak varlıklar belirlendi, her biri için STRIDE başlıklarıyla saldırılar yazıldı, karşılarına önlem ve kanıt kondu. Kanıt sütunundaki testler `npm test`, canlı saldırı denetimleri `npm run guvenlik` ile tekrarlanır. Son canlı sonuç: [güvenlik test raporu](guvenlik-test-raporu.md).

## Korunan varlıklar

1. Öğrenci numarası, telefon, not ortalaması ve transkriptler
2. Hesaplar ve oturumlar
3. Kabul, yoklama, jüri puanı ve sonuçların doğruluğu
4. Açılmamış yarışma teması
5. Ücret ve bütçe kayıtları

## Güven sınırları

- **Tarayıcı → sunucu:** Gelen hiçbir değere güvenilmez; her istek Zod şemasıyla yeniden doğrulanır.
- **Yüklenen dosya → sunucu:** Tür, uzantıdan değil içerikten anlaşılır.
- **Yüklenen oyun → ziyaretçi:** Oyun kodu saldırgan sayılır; ayrı adreste ve kapalı çerçevede çalışır.
- **Dış servis (GitHub, e-posta) → sunucu:** Yavaş ya da kapalı olabilir; sistem onsuz da çalışır.

## Tehditler ve önlemler

| Tehdit | Önlem | Kanıt |
| --- | --- | --- |
| **Kimlik taklidi:** parola deneme | Hesap başına 15 dakikada 6, adres başına 50 deneme; Argon2id; kolay tahmin edilen parola kabul edilmez; hatalı deneme kayda geçer | `auth.test.ts`, `security.test.ts` |
| Oturum çalma | Çerez `HttpOnly`, `Secure`, `SameSite=Lax`, `__Host-` önekli; veritabanında yalnızca özeti durur; kişi oturumlarını tek tek ya da toplu kapatır; parola değişince diğerleri kapanır | `auth.test.ts`, canlı rapor |
| Hesabın var olduğunu öğrenme | Kayıt ve sıfırlama aynı yanıtı verir; olmayan hesapta da parola özeti hesaplanır | `security.test.ts` |
| Bağlantının yeniden kullanılması | Süreli, tek kullanımlık, özetlenmiş belirteç; koşullu güncelleme eşzamanlı iki kullanımdan birini reddeder | `auth.test.ts` |
| **Değiştirme:** gönderilen başvuruyu, onaylı puanı, hakedişi, belgeyi ya da arşivi değiştirme | Uygulama kuralı ve aynı kuralın PostgreSQL tetikleyicisi | `application`, `jury`, `camp`, `certificate`, `report` testleri |
| SQL enjeksiyonu | Prisma ve parametreli sorgu; güvensiz ham sorgu işlevi kaynakta testle yasak | `security.test.ts`, canlı rapor |
| XSS | React kaçışları; betik yalnızca tek kullanımlık nonce ile çalışır; kullanıcı dosyası sitede açılmaz, indirilir | canlı rapor |
| CSRF | Server Action'larda ve veri değiştiren her API adresinde kaynak (Origin) denetimi; `SameSite` çerez | `security.test.ts`, canlı rapor |
| **İnkâr:** "bunu ben yapmadım" | Kritik işlemler kayda geçer; kayıt değiştirilemez, iki yıldan önce silinemez | `security.test.ts` |
| **Bilgi sızması:** başkasının kaydını kimlik değiştirerek açma (IDOR/BOLA) | Rol, etkinlik ve sahiplik koşulu sorgunun içindedir; yetkisize 404 döner | `security.test.ts`, canlı rapor |
| Barındırılan veritabanının hazır API'siyle tabloları okuma | Uygulama bu API'yi kullanmaz; göç, onun rollerinin tablo yetkisini kaldırır; yayın kılavuzu API'yi kapattırır | `yayin_erisim` göçü |
| Depodaki dosyanın adresini bulma | Kova herkese kapalıdır; dosya yalnızca yetki denetiminden sonra uygulama üzerinden verilir | `storage.ts`, `security.test.ts` |
| Temanın erken öğrenilmesi | Süre dolmadan sunucu temayı hiçbir yanıta koymaz | `jam.test.ts` |
| Hata mesajından sızıntı | Beklenmeyen hatada genel mesaj; ayrıntı yalnızca sunucu günlüğünde | canlı rapor |
| Fotoğraf ve videodaki konum | Fotoğraf yeniden kodlanır, videodaki koordinat sıfırlanır | `social.test.ts` |
| Excel'de formül çalıştırma | Dışa aktarılan hücreler metin olarak yazılır | `core.test.ts`, `report.test.ts` |
| **Hizmet engelleme:** istek yağmuru | Oturum başına dakikada 600, adres başına 3000 istek; giriş, yükleme, oy ve yorumda ayrı sınırlar | canlı rapor |
| Depoyu doldurma | Dosya boyutu, kişi başına 500 MB ve toplam depo sınırı | `security.test.ts` |
| Yükleme parçalarını karıştırma ya da başkasının parçasını kullanma | Parça, yükleyen kişinin kimliğiyle saklanır; tür ve içerik denetimi birleştirilen dosyada yapılır; yarım kalan parçalar silinir | `upload.test.ts` |
| Zip bombası, görsel bombası | Boyut açılmadan okunur; piksel sınırı | `game.test.ts`, `security.test.ts` |
| **Yetki yükseltme:** zararlı HTML5 oyun | Ayrı adres, `sandbox` çerçeve; panel ve API o adreste hiç yoktur | `game.test.ts`, canlı rapor |
| Zararlı dosya | İçerik imzası denetimi; betikli PDF, makrolu belge ve program taşıyan ders paketi reddedilir | `security.test.ts` |
| Sunucuya istek yaptırma (SSRF) | Kullanıcının yazdığı adrese istek atılmaz; GitHub isteği yalnızca `api.github.com` adresine gider | `github.ts` |

## Kabul edilen riskler

- **Virüs taraması yok.** Ücretsiz barındırmada tarayıcı çalıştırılamıyor. İndirilen oyun ve materyaller denetlenen türlerle sınırlı; bilinen bir virüsün hepsini yakalamaz.
- **İki adımlı doğrulama yok.** Yönetici hesabı için ileride eklenmesi önerilir.
- **Ani istek sınırı sunucunun belleğindedir.** Sunucu çoğalırsa her kopya ayrı sayar. İş kuralı sınırları ortak veritabanındadır.
- **İstemci adresi barındırma hizmetinin yazdığı başlıktan okunur.** Sunucu önünde güvenilir bir vekil olmadan yayınlanırsa adres sınırı aldatılabilir.
- **CSP'de `style-src 'unsafe-inline'` var.** React'in `style` özelliği için gerekli; betik çalıştırmaya izin vermez.
- **Depo kotası yükleme anında ölçülür.** Aynı anda biten iki yükleme sınırı küçük bir miktar aşabilir.
