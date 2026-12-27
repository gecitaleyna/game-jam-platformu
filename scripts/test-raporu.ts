/** Bütün birim ve entegrasyon testlerini koşar, 26. maddedeki 24 kabul testini kanıtlarıyla eşleştirir: npm run rapor */
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

/** [beklenen davranış, dosya, test adının başı]. Test adı değişirse rapor hata verir; kanıtsız madde kalmaz. */
const ACCEPT: [string, string, string[]][] = [
  ['Mükerrer başvuru engellenir', 'application', ['aynı anda gelen gönderimlerden yalnızca biri geçer', 'aynı öğrenci numarası iki hesaptan başvuramaz']],
  ['Son kontenjan için eşzamanlı kabul kotayı aşmaz', 'selection', ['son yer için aynı anda yapılan kabullerden tam olarak biri geçer', 'kontenjanı veritabanı da korur']],
  ['Önceki ret tanınır', 'selection', ['önceki etkinlikte reddedilen öğrenci numarasından tanınır']],
  ['E-posta hatasında kabul kaydı korunur ve tekrar gönderilir', 'selection', ['parolasız adaya bir kez kullanılan etkinleştirme bağlantısı gider; e-posta hatası kabulü bozmaz']],
  ['Geçici kimlik bilgisi yeniden kullanılamaz', 'auth', ['doğrulanmadan giriş yapılamaz; bağlantı bir kez çalışır', 'sıfırlama bağlantısı tek kullanımlıktır ve süresi dolar']],
  ['Başkasının transkriptine erişim engellenir', 'application', ['başkasının transkripti okunamaz, etkinliğin organizatörü okuyabilir']],
  ['Yetkisiz etkinliğe erişim engellenir', 'security', ['başka etkinliğin organizatörü başvuruya ve transkripte ulaşamaz']],
  ['Süresi dolmuş QR reddedilir', 'attendance', ['eskiyen, uydurma, süresi dolan ve kapatılan kodu reddeder']],
  ['Mükerrer yoklama reddedilir', 'attendance', ['geçerli kodu bir kez kabul eder; aynı anda gelen tekrarları reddeder']],
  ['Yetersiz tasarımcıda tutarsız takım üretilmez', 'jam', ['yetersiz tasarımcıda hiçbir şey yazılmaz, eski ön izleme bozulmaz']],
  ['Yarışma teması erken okunamaz', 'jam', ['saati gelmeden hiçbir yoldan okunamaz, gelince kendiliğinden açılır']],
  ['Ayrılan üyenin yetkileri güncellenir', 'jam', ['etkinlikten çıkarılınca takım, görev ve rol erişimi birlikte kapanır']],
  ['Süre sonrası teslim engellenir', 'game', ['PDF 26/13: süre dolunca teslim, düzenleme, görsel ve sürüm seçimi kapanır; veritabanı da reddeder']],
  ['Başka jürinin puanı değiştirilemez', 'jury', ['PDF 26: jüri başka jürinin puanını göremez, değiştiremez']],
  ['Hatalı ağırlıklar reddedilir', 'jury', ['PDF 26: hatalı ağırlık ve aralık reddedilir']],
  ['Onaylı hakediş korunur', 'camp', ['onaylanan süreden hesaplar; tarife değişince onaylı tutar korunur']],
  ['Süre düzeltmesi denetlenir', 'camp', ['düzeltmeyi eski değerleriyle kaydeder; kayıtsız değişikliği veritabanı da reddeder']],
  ['Başka kişinin ücreti okunamaz', 'camp', ['kişi yalnızca kendi hakedişini görür ve kendi hakedişini onaylayamaz']],
  ['Zararlı ve izinsiz dosya reddedilir', 'security', ['zararlı imza, makro ve program taşıyan dosyaları reddeder']],
  ['Yeni görsel tema eskiyi etkilemez', 'event', ['kopya bağımsızdır: yeni temayı ve formu değiştirmek eskisini değiştirmez']],
  ['GitHub kesintisinde sistem çalışır', 'jam', ['GitHub kapalıyken hata fırlatmaz']],
  ['İptal edilen belge geçersizdir', 'certificate', ['verilen belge değişmez, silinmez; iptal geri alınmaz ve otomatik yenilenmez']],
  ['HTML5 oyun yalıtılmıştır', 'game', ['oynatma imzası: süreli, değiştirilemez, yalnızca o sürümün dosyaları']],
  ['Eşzamanlı oylar tutarlı kalır', 'jury', ['PDF 26: aynı anda gelen oylar tek oy olur; oy taşınabilir']],
]
const EXTRA: Record<number, string> = { 23: ' Ek olarak [canlı saldırı raporu](guvenlik-test-raporu.md): panel ve API oyun adresinde açılmaz.', 2: ' Ek olarak [yük testi](yuk-testi.md): tek yere aynı anda çok sayıda kabul.' }

const out = path.join(mkdtempSync(path.join(tmpdir(), 'rapor-')), 'sonuc.json')
spawnSync(process.execPath, ['node_modules/vitest/vitest.mjs', 'run', '--reporter=json', `--outputFile=${out}`], { stdio: ['ignore', 'ignore', 'ignore'] })
type Result = { numTotalTests: number; numPassedTests: number; numFailedTests: number; testResults: { name: string; startTime: number; endTime: number; assertionResults: { title: string; ancestorTitles: string[]; status: string }[] }[] }
const result = JSON.parse(readFileSync(out, 'utf8')) as Result
const files = new Map(result.testResults.map((f) => [path.basename(f.name, '.test.ts'), f]))

const rows = ACCEPT.map(([want, file, titles], i) => {
  const found = titles.map((t) => files.get(file)?.assertionResults.find((a) => a.title === t))
  const lost = titles.filter((_, k) => !found[k])
  if (lost.length) throw new Error(`Kabul testi ${i + 1} için test bulunamadı: ${file} / ${lost.join(' / ')}`)
  const ok = found.every((a) => a!.status === 'passed')
  return { ok, text: `| ${String(i + 1).padStart(2, '0')} | ${want} | \`${file}\`: ${titles.join('; ')}.${EXTRA[i + 1] ?? ''} | ${ok ? 'Geçti' : '**Kaldı**'} |` }
})
const failed = result.testResults.flatMap((f) => f.assertionResults.filter((a) => a.status === 'failed').map((a) => `${path.basename(f.name)}: ${a.title}`))
writeFileSync('docs/test-raporu.md', `# Test raporu

Bu dosyayı \`npm run rapor\` üretir; elle düzenlenmez.

Son çalıştırma: ${new Intl.DateTimeFormat('tr', { dateStyle: 'long', timeStyle: 'short', timeZone: 'Europe/Istanbul' }).format(new Date())}. ${result.numTotalTests} testin ${result.numPassedTests} tanesi geçti${failed.length ? `, ${failed.length} tanesi kaldı` : ''}.

## Test katmanları

| Katman | Komut | Ne denenir? |
| --- | --- | --- |
| Birim ve entegrasyon | \`npm test\` | İş kuralları, yetki, doğrulama, eşzamanlılık ve dosya güvenliği; gerçek PostgreSQL üstünde |
| Uçtan uca | \`npm run e2e\` | Kayıttan kilitli başvuruya kadar bütün yol, QR yoklama, jüri, rol menüleri, WCAG A ve AA taraması, telefon görünümü; gerçek tarayıcıda |
| Canlı saldırı | \`npm run guvenlik\` | Yetki, CSRF, enjeksiyon, başlıklar, istek sınırı ([rapor](guvenlik-test-raporu.md)) |
| Yük | \`npm run yuk\` | Aynı anda 200 başvuru, oyun teslimi, sayfa hızı ([rapor](yuk-testi.md)) |
| Yedek | \`npm run yedek\` | Yedek geçici veritabanına yüklenir, her tablo karşılaştırılır |

## 26. maddedeki kabul testleri

| No | Beklenen davranış | Kanıt | Sonuç |
| --- | --- | --- | --- |
${rows.map((r) => r.text).join('\n')}

## Dosyalara göre

| Dosya | Test | Geçen |
| --- | --- | --- |
${[...files].sort(([a], [b]) => a.localeCompare(b)).map(([n, f]) => `| ${n} | ${f.assertionResults.length} | ${f.assertionResults.filter((a) => a.status === 'passed').length} |`).join('\n')}
${failed.length ? `\n## Kalanlar\n\n${failed.map((f) => `- ${f}`).join('\n')}\n` : ''}`)
console.log(`${result.numPassedTests}/${result.numTotalTests} test, ${rows.filter((r) => r.ok).length}/24 kabul testi geçti`)
for (const f of failed) console.log('KALDI', f)
process.exit(failed.length ? 1 : 0)
