# Yetki matrisi

Yetki sunucuda, her sayfa, işlem ve API isteğinde denetlenir. Arayüzde bir düğmenin görünmemesi güvenlik önlemi sayılmaz.

Üç soru sırayla sorulur:

1. **Rol:** Kişinin rolü bu izni taşıyor mu? ([permissions.ts](../src/server/permissions.ts))
2. **Etkinlik:** Rol bu etkinlik için mi verilmiş? Sistem yöneticisi dışındaki her rol tek etkinliğe bağlıdır.
3. **Sahiplik:** Kayıt kişinin kendisine, takımına ya da atandığı eğitime mi ait?

Yetkisi olmayan kişi "yetkin yok" yerine "bulunamadı" (404) yanıtı alır; böylece kaydın var olduğu da anlaşılmaz.

## Rollerin izinleri

Bu tablo testte koddaki matrisle karşılaştırılır; biri değişip öteki kalırsa test düşer.

| İzin | Sistem yöneticisi | Organizatör | Eğitmen | Yardımcı eğitmen | Jüri | Katılımcı |
| --- | --- | --- | --- | --- | --- | --- |
| `user:manage` | Evet | – | – | – | – | – |
| `event:edit` | Evet | Evet | – | – | – | – |
| `application:read` | Evet | Evet | – | – | – | – |
| `application:decide` | Evet | Evet | – | – | – | – |
| `camp:teach` | – | – | Evet | Evet | – | – |
| `jury:score` | – | – | – | – | Evet | – |
| `event:participate` | – | – | – | – | – | Evet |

Ziyaretçi ve başvuru sahibi ayrıca saklanan roller değildir: oturumu olmayan kişi ziyaretçidir, başvurusu olan kişi başvuru sahibidir.

## Kaynak bazında kurallar

| Kaynak | Kim görür | Kim değiştirir |
| --- | --- | --- |
| Başvuru | Sahibi, etkinliğin organizatörü | Sahibi, yalnızca gönderene kadar ya da onaylı düzeltmede |
| Transkript | Sahibi, etkinliğin organizatörü (her açılış kayda geçer) | Sahibi, yalnızca gönderene kadar |
| Aday listesi ve davet | Organizatör | Organizatör; davete yalnızca aday yanıt verir |
| Yoklama | Kişinin kendisi, eğitmenler, organizatör | Eğitimin eğitmeni ve organizatör; değişiklik geçmişi silinmez |
| Hakediş | Yalnızca ilgili eğitmen ve organizatör | Organizatör; onaylanan kayıt ancak gerekçeyle düzeltilir |
| Yarışma teması | Açılana kadar yalnızca organizatör | Organizatör |
| Takım alanı ve teslim | Takım üyeleri, organizatör | Takım üyeleri, süre dolana kadar |
| Jüri puanı | Puanı veren jüri; organizatör ilerlemeyi ve sonucu görür | Yalnızca puanı veren jüri, onaylayana kadar |
| Paylaşım | Seçilen kitle: etkinliktekiler ya da herkes | Sahibi düzenler ve siler; organizatör kaldırır |
| Belge | Sahibi, organizatör; numarayı bilen herkes doğrular | Verilen belge değişmez, yalnızca iptal edilir |
| Bütçe ve sponsor | Organizatör | Organizatör |
| Denetim kaydı | Yönetici hepsini, organizatör kendi etkinliğini | Hiç kimse |
| Kullanıcılar, fakülte ve bölümler | Sistem yöneticisi | Sistem yöneticisi |
| Kişisel veri kopyası | Yalnızca kişinin kendisi | – |
