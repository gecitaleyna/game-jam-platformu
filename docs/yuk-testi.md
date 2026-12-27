# Eşzamanlı kullanım ve hız testi

Bu dosyayı `npm run yuk` üretir; elle düzenlenmez. Test her seferinde sıfırdan veritabanı kurar, üretim derlemesini çalıştırır ve gerçek HTTP istekleri gönderir. Sunucu, veritabanı ve istekleri gönderen program aynı bilgisayardadır; internet gecikmesi yoktur.

Son çalıştırma: 27 Aralık 2026 03:12. Bilgisayar: 12th Gen Intel(R) Core(TM) i7-12700H, 20 iş parçacığı, 8 GB bellek, test başlarken 0,6 GB boş. Tek sunucu süreci.

## Süreler

Süreler milisaniyedir. p95: isteklerin %95'i bu süreden kısa sürdü.

| İstek | Toplam | Aynı anda | p50 | p95 | En uzun | İstek/sn | Hata |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Açılış sayfası | 400 | 50 | 432 | 653 | 828 | 112 | 0 |
| Etkinlik sayfası | 400 | 50 | 555 | 648 | 740 | 88 | 0 |
| Geçen yılın oyunları | 400 | 50 | 620 | 785 | 874 | 79 | 0 |
| Başvuru formu, giriş yapmış | 400 | 50 | 594 | 785 | 923 | 83 | 0 |
| Başvuru listesi, organizatör | 200 | 20 | 259 | 429 | 472 | 74 | 0 |
| Transkript yükleme | 200 | 100 | 905 | 1275 | 1307 | 94 | 0 |
| Başvuru gönderme, hepsi aynı anda | 200 | 200 | 5199 | 5403 | 5406 | 37 | 0 |
| Oyun teslimi, 8 MB, takım başına aynı anda 2 kişi | 8 | 8 | 4236 | 4360 | 4360 | 2 | 0 |

## Veri doğru kaldı mı?

| Denetim | Beklenen | Görülen | Sonuç |
| --- | --- | --- | --- |
| 200 kişinin başvurusu kaydedildi | 200 | 200 | Geçti |
| Kişi başına tek onay e-postası kuyruğa girdi | 200 | 200 | Geçti |
| Aynı kişiden aynı anda 20 gönderim: tek başvuru, değişmedi | 1 | 1 | Geçti |
| Tek yer aynı anda 50 adaya verilmek istendi: yalnızca biri yer aldı | 1 | 1 | Geçti |
| 50 aday aynı anda katılımı onayladı: kontenjan aşılmadı | 1 | 1 | Geçti |
| Bütün teslimler kaydedildi | 8 | 8 | Geçti |
| Sürüm numaraları çakışmadı | 8 | 8 | Geçti |
