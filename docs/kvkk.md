# Kişisel veri envanteri ve saklama politikası

Kullanıcıya gösterilen metin: `/kvkk`. Metindeki tablo ile temizlik işi aynı sabitleri kullanır ([policy.ts](../src/modules/privacy/policy.ts)).

> Aydınlatma metni bir taslaktır. Gerçek kullanımdan önce üniversitenin KVKK biriminin onaylaması gerekir.

## Ne zaman ne silinir?

| Veri | Süre | Nasıl |
| --- | --- | --- |
| Transkript | Sonuçlardan sonra 12 ay (etkinlik ayarı) | Dosya ve kaydı silinir, tarihi yazılır |
| Ad, numara, telefon, ortalama, yanıtlar, gönderim kopyaları | Sonuçlardan sonra 36 ay (etkinlik ayarı) | Silinir; bölüm, sınıf ve sonuç adsız kalır |
| Gönderilmemiş taslak | Sonuçlardan sonra 1 ay | Aynı |
| Hiçbir başvuruya bağlanmayan transkript | 2 gün | Dosya silinir |
| Doğrulanmamış hesap | 30 gün | Satır silinir |
| Kapanan oturum, süresi dolan bağlantı | 30 gün | Satır silinir |
| Gönderilen e-postanın adresi | 180 gün | Adres silinir; aynı e-posta yeniden gitmesin diye satır kalır |
| Denetim kaydı | 2 yıl | Satır silinir; daha erken silmeyi veritabanı reddeder |

Temizlik, zamanlanmış işle (`/api/cron`) çalışır ve her seferinde en çok 200 başvuru işler. Yöneticinin denetim sayfası sıradaki tarihleri gösterir.

## Kişinin hakları

- **Bilgi ve kopya:** Profil sayfasındaki "Verilerimi indir" bütün kayıtlarını JSON olarak verir. Başkasının verisi ve organizatörün değerlendirme notu girmez.
- **Silme:** Kişi parolasıyla kendi hesabını siler. Süren etkinlikteki başvurusu tamamen, biten etkinliktekinin kişisel kısmı silinir. Belgelerindeki ve oyun künyesindeki adı kalkar, belgeleri iptal edilir.
- **Görünürlük:** Paylaşımın kitlesini sahibi seçer. Etiketlenen kişi etiketini kaldırır ya da etiketlenmeyi tümüyle kapatır. Etkinlik arşivlense de bu haklar açıktır.

## Kendi hesabını silemeyenler

Eğitmen, jüri, organizatör ve ödeme kaydı olan kişiler: bu kayıtlar başkalarının sonucunu ve mali belgeleri etkiler. Süren etkinlikte yeri olan katılımcı önce etkinlikten ayrılır.

## Tasarım kararları

- **Neden satırı silmek yerine boşaltıyoruz?** Arşivdeki sayılar ve "daha önce kabul edilmedi" bilgisi korunmalı. Kişiye geri dönülebilen alanlar boşaltılınca kalan satır yalnızca sayım değeri taşır.
- **Değişmez kayıtlarda ad nasıl siliniyor?** Belge ve oyun sürümü tetikleyicileri yalnızca silme işleminin açtığı ayarla ve yalnızca ad alanı için izin verir. Sonuçlar o sırada bile değiştirilemez.
- **Kalan iz:** Yönetici gerekçeleri ve soru-destek yazışmaları serbest metindir; içine yazılmış bir ad kendiliğinden silinmez. Yedeklerdeki kopyalar yedek süresi dolunca kaybolur.
