# Tohum: Oyun Geliştirme Kampı ve Game Jam Platformu

Balıkesir Üniversitesi, İleri İnternet Programlama dönem projesi. Başvurudan arşive kadar bütün süreci yönetir: başvuru ve seçim, eğitim ve yoklama, takım kurma, oyun teslimi, jüri ve halk oyu, belge, bütçe, paylaşım.

**Canlı site:** https://tohum-game-jam.vercel.app

Fikir: her katılımcı bir tohumdur. Açılış sayfasında kaydırdıkça tohum ekilir, kampta filizlenir, jamde çiçek açar.

## Teknolojiler

Next.js 16, React 19, TypeScript, PostgreSQL 17, Prisma 7, Zod, three.js, Vitest, Playwright. Neden bunlar seçildi: [mimari](docs/mimari.md).

## Bilgisayarda çalıştırma

Gerekenler: Node.js 22 ve Docker.

```bash
npm install
cp .env.example .env      # CRON_SECRET (en az 32 karakter) ve DEMO_PASSWORD (en az 12 karakter) yaz
npm run db:up             # PostgreSQL'i açar, geliştirme ve test veritabanlarını kurar
npm run db:migrate        # tabloları oluşturur
npm run db:seed           # sentetik demo verisi, yaklaşık bir dakika
npm run dev               # http://localhost:3100
```

Demo hesapları `yonetici`, `organizator`, `organizator2`, `egitmen`, `yardimci`, `juri`, `aday` ve `katilimci`; hepsi `@example.test` ile biter. Parolaları `.env` dosyasına yazdığın `DEMO_PASSWORD` değeridir. E-postalar gerçekten gönderilmez, `storage/mail` klasörüne yazılır.

Demo verisinde yedi etkinlik vardır: başvurusu açık, seçimde, kampta, jamde ve jüride birer etkinlik ile 2024 ve 2025'ten arşivlenmiş iki etkinlik.

## Komutlar

| Komut | Ne yapar? |
| --- | --- |
| `npm run dev` | Geliştirme sunucusu |
| `npm run build`, `npm start` | Üretim derlemesi ve sunucusu |
| `npm run db:test`, sonra `npm test` | Test veritabanını hazırlar, birim ve entegrasyon testlerini koşar |
| `npm run e2e` | Tarayıcıdan uçtan uca testler (önce `npm run build`) |
| `npm run yuk` | Eşzamanlı kullanım ve hız testi (önce `npm run build`) |
| `npm run guvenlik` | Çalışan üretim sunucusuna saldırı denetimleri |
| `npm run rapor` | Testleri koşar, 24 kabul testinin raporunu yazar |
| `npm run yedek` | Yedek alır ve geri yüklenebildiğini dener |
| `npm run er` | ER diyagramını şemadan üretir |

## Belgeler

- [Mimari ve teknoloji gerekçeleri](docs/mimari.md)
- [Veri modeli ve ER diyagramı](docs/veri-modeli.md)
- [API](docs/api.md)
- [Yetki matrisi](docs/yetki-matrisi.md)
- [Tehdit analizi](docs/tehdit-analizi.md) ve [güvenlik test raporu](docs/guvenlik-test-raporu.md)
- [Kişisel veriler](docs/kvkk.md)
- [Test raporu ve kabul testleri](docs/test-raporu.md), [yük testi](docs/yuk-testi.md), [3B performans](docs/performans.md)
- [Yayına alma, yedekleme ve geri yükleme](docs/yayin.md)
- [Sürüm notları](SURUM-NOTLARI.md)

## Bilinen sınırlılıklar

- **Virüs taraması sınırlı.** Tür, içerik ve bilinen zararlı imza denetlenir; tam bir virüs tarayıcısı yoktur.
- **Ücretsiz plan sınırları.** Veritabanı 500 MB, dosyalar 1 GB, tek dosya 50 MB. Uygulama yüklemeleri toplam 900 MB'ta durdurur.
- **E-posta** ücretsiz bir hesaptan gönderilir; günlük gönderim sınırı vardır. Sınır dolarsa iletiler kuyrukta bekler ve yeniden denenir.
- **Zamanlanmış işler** yaklaşık 10 dakikada bir çalışır, yoğunlukta gecikebilir. Temanın açılması gibi saate bağlı kurallar buna bağlı değildir, her istekte saate bakılır.
- **İki adımlı doğrulama yok.** Öğrenci bilgi sistemiyle bağlantı da yok; bölüm ve ortalama beyandır, transkriptle karşılaştırılır.
- **Aydınlatma metni taslaktır**, kurum onayı gerekir.
