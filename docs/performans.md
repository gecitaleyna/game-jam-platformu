# 3B açılış sayfasının hızı

Ölçüm: Intel UHD (tümleşik ekran kartı), 1360×768, üretim derlemesi, Edge. Süreler ekran kartının kendi sayacından (`EXT_disjoint_timer_query`) alınan medyandır. Ölçüm sırasında bilgisayarda başka programlar da açıktı; değerler birkaç ms oynayabilir.

| | Önce | Sonra |
| --- | --- | --- |
| Kare başına ekran kartı süresi, 13 nokta | 8,6 – 19,4 ms | 6,4 – 12,2 ms |
| Bu sırada çizim genişliği | 1020 piksele kadar düşüyordu | 1360, düşmedi |
| En kalabalık karede üçgen | 856 bin | 386 bin |
| En kalabalık karede çizim çağrısı | 358 | 230 |
| Kurulumda en uzun takılma | 957 ms | 294 ms |

60 kare/sn için sınır 16,7 ms'dir. "Sonra" sütununda alan derinliği, kayan yıldız ve raf ışıkları gibi yeni efektler de vardır.

Tarayıcı ilk kez 3B açtığında ekran kartı işlemini başlatır; yeni profilde bu tek seferlik iş 1,5–4 saniye sürdü ve iki sürümde de var. Bu sırada sayfa yazıları ve çizim arka planı görünür.

## Ne yapıldı?

- **Dilimleme:** Çim ve çiçekler 12–24 birimlik dilimlere bölünür. Kameranın görmediği, sisin ardında kalan ve henüz filizlenmemiş dilim çizilmez.
- **Uzakta sade geometri:** 17 birimden uzaktaki bitki daha az üçgenle çizilir.
- **Çizim sırası:** Gökyüzü en son boyanır; çimenin örttüğü pikseller iki kez hesaplanmaz.
- **Kenar yumuşatma:** Karenin yaklaşık yarısını yediği ölçüldü. Tümleşik kartta 4 yerine 2 örnek kullanılır.
- **Parçalı kurulum:** Sahne parçalar hâlinde kurulur, gölgelendiriciler yolculuk başlamadan derlenir.
- **Uyarlanan kalite:** Kare süresi 22 ms'yi aşarsa kalite basamak basamak iner. İnmek hızı artırmıyorsa (pil tasarrufu gibi) tam kaliteye döner.
- **Gerekmedikçe çizme:** Sekme gizliyken ya da kişi hareketi durdurduğunda çizim yapılmaz.

## Erişilebilirlik

- Üst menüdeki düğme hareketi durdurur ve seçim hatırlanır.
- Cihazda "hareketi azalt" açıksa sahne durgun başlar.
- Klavyeyle gezince ilgili kart kendiliğinden görünür yere gelir.
- 3B açılamazsa çizim arka planı kalır; bütün bilgiler `/etkinlik/...` sayfasında da vardır.
