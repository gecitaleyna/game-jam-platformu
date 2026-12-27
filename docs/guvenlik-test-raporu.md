# Güvenlik test raporu

Bu dosyayı `npm run guvenlik` üretir; elle düzenlenmez. Çalışan üretim derlemesine karşı, demo verisiyle koşulur.

Son çalıştırma: 27 Aralık 2026 03:16. Sonuç: 78 denetimin 78 tanesi geçti.

## Yetki (IDOR/BOLA)

| Denetim | Görülen | Sonuç |
| --- | --- | --- |
| Oturumsuz istek: /api/dosya | 401 | Geçti |
| katılımcı yetkisiz ister: /api/dosya | 404 | Geçti |
| jüri yetkisiz ister: /api/dosya | 404 | Geçti |
| aday yetkisiz ister: /api/dosya | 404 | Geçti |
| Oturumsuz istek: /api/secim | 401 | Geçti |
| katılımcı yetkisiz ister: /api/secim | 404 | Geçti |
| jüri yetkisiz ister: /api/secim | 404 | Geçti |
| aday yetkisiz ister: /api/secim | 404 | Geçti |
| Oturumsuz istek: /api/butce | 401 | Geçti |
| katılımcı yetkisiz ister: /api/butce | 404 | Geçti |
| jüri yetkisiz ister: /api/butce | 404 | Geçti |
| aday yetkisiz ister: /api/butce | 404 | Geçti |
| Oturumsuz istek: /api/hakedis | 401 | Geçti |
| katılımcı yetkisiz ister: /api/hakedis | 404 | Geçti |
| jüri yetkisiz ister: /api/hakedis | 404 | Geçti |
| aday yetkisiz ister: /api/hakedis | 404 | Geçti |
| Oturumsuz istek: /api/yoklama | 401 | Geçti |
| katılımcı yetkisiz ister: /api/yoklama | 404 | Geçti |
| jüri yetkisiz ister: /api/yoklama | 404 | Geçti |
| aday yetkisiz ister: /api/yoklama | 404 | Geçti |
| Oturumsuz istek: /api/yoklama-kodu | 401 | Geçti |
| katılımcı yetkisiz ister: /api/yoklama-kodu | 404 | Geçti |
| jüri yetkisiz ister: /api/yoklama-kodu | 404 | Geçti |
| aday yetkisiz ister: /api/yoklama-kodu | 404 | Geçti |
| Oturumsuz istek: /api/istatistik | 401 | Geçti |
| katılımcı yetkisiz ister: /api/istatistik | 404 | Geçti |
| jüri yetkisiz ister: /api/istatistik | 404 | Geçti |
| aday yetkisiz ister: /api/istatistik | 404 | Geçti |
| Karşı denetim, yetkili organizatör açabilir: /api/secim | 200 | Geçti |
| Karşı denetim, yetkili organizatör açabilir: /api/butce | 200 | Geçti |
| Karşı denetim, yetkili organizatör açabilir: /api/hakedis | 200 | Geçti |
| Karşı denetim, yetkili organizatör açabilir: /api/yoklama | 200 | Geçti |
| Karşı denetim, yetkili organizatör açabilir: /api/yoklama-kodu | 200 | Geçti |
| Karşı denetim, yetkili organizatör açabilir: /api/istatistik | 200 | Geçti |
| Yetkili organizatör aynı transkripti açabilir (denetim doğru çalışıyor) | 200 | Geçti |
| Katılımcı yönetim sayfasını açar: /panel/kullanicilar | 200 | Geçti |
| Katılımcı yönetim sayfasını açar: /panel/denetim | 200 | Geçti |
| Katılımcı yönetim sayfasını açar: /panel/istatistik | 200 | Geçti |
| Katılımcı yönetim sayfasını açar: /panel/basvurular | 200 | Geçti |
| Uydurma oturum çerezi | 401 | Geçti |
| Kapatılan oturum hemen geçersiz olur | 401 | Geçti |

## CSRF ve istek kaynağı

| Denetim | Görülen | Sonuç |
| --- | --- | --- |
| Başka siteden gönderim: /api/transkript | 403, 403 | Geçti |
| Başka siteden gönderim: /api/materyal | 403, 403 | Geçti |
| Başka siteden gönderim: /api/paylasim | 403, 403 | Geçti |
| Başka siteden gönderim: /api/oyun-surumu | 403, 403 | Geçti |
| Başka siteden gönderim: /api/oyun-gorseli | 403, 403 | Geçti |
| Başka siteden gönderim: /api/takim-gorseli | 403, 403 | Geçti |
| Başka siteden gönderim: /api/sponsor-logo | 403, 403 | Geçti |
| Başka siteden gönderim: /api/etkinlik-gorseli | 403, 403 | Geçti |
| Başka siteden gönderim: /api/parca | 403, 403 | Geçti |
| Oyun adresinden ana siteye gönderim | 403 | Geçti |
| Zamanlayıcı anahtarsız ve yanlış anahtarla | 403, 403 | Geçti |

## Enjeksiyon ve XSS

| Denetim | Görülen | Sonuç |
| --- | --- | --- |
| Betik yansıtma: /etkinlikler?q= | 200 | Geçti |
| Betik yansıtma: /oyunlar?q= | 404 | Geçti |
| Betik yansıtma: /belge/ | 200 | Geçti |
| Betik yansıtma: /giris?durum= | 200 | Geçti |
| SQL metni: ' OR '1'='1 | 200 | Geçti |
| SQL metni: '; DROP TABLE "User";-- | 200 | Geçti |
| SQL metni: 1 UNION SELECT "password | 200 | Geçti |
| Bozuk dosya kimliği: 1 | 404 | Geçti |
| Bozuk dosya kimliği: ../../.env | 404 | Geçti |
| Bozuk dosya kimliği: ..%2f..%2f.env | 404 | Geçti |
| Bozuk dosya kimliği: 01a2b316-683c-75 | 404 | Geçti |

## Güvenlik başlıkları ve çerez

| Denetim | Görülen | Sonuç |
| --- | --- | --- |
| CSP: betikler yalnızca tek kullanımlık nonce ile çalışır | nonce var, unsafe yok | Geçti |
| CSP nonce her istekte değişir | farklı | Geçti |
| x-frame-options | DENY | Geçti |
| x-content-type-options | nosniff | Geçti |
| cross-origin-opener-policy | same-origin | Geçti |
| cross-origin-resource-policy | same-origin | Geçti |
| referrer-policy | strict-origin-when-cross-origin | Geçti |
| strict-transport-security | max-age=63072000; includeSubDomains | Geçti |
| Sunucu yazılımı ilan edilmez | başlık yok | Geçti |
| Kişisel yanıt önbelleğe alınmaz | private, no-store | Geçti |

## Oyun yalıtımı ve hata mesajları

| Denetim | Görülen | Sonuç |
| --- | --- | --- |
| Oyun dosyası ana adresten açılmaz | 404 | Geçti |
| Panel ve API oyun adresinden açılmaz | 404, 404 | Geçti |
| Bozuk istek iç ayrıntı sızdırmaz | 422 {"message":"Gönderilen form okunamadı. Sayfayı yenileyip yeniden dene."} | Geçti |

## İstek sınırı

| Denetim | Görülen | Sonuç |
| --- | --- | --- |
| 660 hızlı istekten 600 sonrası 429 alır | 67 istek durduruldu | Geçti |
| Aynı ağdaki başka kişi etkilenmez | 200 | Geçti |
