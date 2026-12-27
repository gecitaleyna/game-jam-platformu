/**
 * Çalışan sunucuya dışarıdan saldırır ve sonucu docs/guvenlik-test-raporu.md dosyasına yazar.
 * Kullanım: npm run guvenlik   (sunucu localhost:3100'de çalışırken, demo verisiyle)
 * Yalnızca yerel adrese gider. Demo kişileri için açtığı oturumları sonunda kapatır, başka kayıt değiştirmez.
 */
import 'dotenv/config'
import { writeFileSync } from 'node:fs'
import { request } from 'node:http'
import { createSession } from '../src/modules/auth/service'
import { db } from '../src/server/db'

const BASE = new URL(process.env.APP_URL!)
const GAMES = new URL(process.env.GAME_URL!)
if (BASE.hostname !== 'localhost') throw new Error('Tarama yalnızca yerel sunucuda çalışır.')
const COOKIE = '__Host-oturum'

type Reply = { status: number; headers: Record<string, string | string[] | undefined>; body: string }
/** fetch Host ve Origin başlığını değiştirmeye izin vermediği için http kullanılır. */
const call = (path: string, o: { as?: string; method?: string; headers?: Record<string, string>; body?: string | Buffer; host?: string } = {}) =>
  new Promise<Reply>((resolve, reject) => {
    const r = request({ hostname: '127.0.0.1', port: BASE.port, path, method: o.method ?? 'GET', headers: { Host: o.host ?? BASE.host, ...(o.as && { Cookie: `${COOKIE}=${o.as}` }), ...(o.body && { 'Content-Length': Buffer.byteLength(o.body) }), ...o.headers } }, (res) => {
      const parts: Buffer[] = []
      res.on('data', (d: Buffer) => parts.push(d))
      res.on('end', () => resolve({ status: res.statusCode!, headers: res.headers, body: Buffer.concat(parts).toString('utf8') }))
    })
    r.setTimeout(20_000, () => r.destroy(new Error(`zaman aşımı: ${path}`)))
    r.on('error', reject)
    r.end(o.body)
  })

const results: { group: string; name: string; ok: boolean; seen: string }[] = []
const check = (group: string, name: string, ok: boolean, seen: unknown) => results.push({ group, name, ok, seen: String(seen) })

const who = async (name: string) => (await db.user.findUniqueOrThrow({ where: { email: `${name}@example.test` } })).id
const ids: string[] = []
const login = async (name: string) => { const { token } = await createSession(await who(name), 'guvenlik-taramasi'); ids.push(token); return token }

const [admin, organizer, participant, judge, applicant] = [await login('yonetici'), await login('organizator'), await login('katilimci'), await login('juri'), await login('aday')]
const organizerId = await who('organizator')
const own = (await db.roleAssignment.findMany({ where: { userId: organizerId, role: 'ORGANIZER' }, select: { eventId: true } })).map((r) => r.eventId!)
const foreign = await db.event.findFirst({ where: { id: { notIn: own } }, select: { id: true } })
const transcript = await db.application.findFirstOrThrow({ where: { transcriptId: { not: null }, status: 'SUBMITTED', eventId: { in: own }, user: { email: { not: { in: ['aday@example.test', 'katilimci@example.test'] } } } }, select: { id: true, transcriptId: true, eventId: true, event: { select: { slug: true } } } })
const training = await db.training.findFirstOrThrow({ where: { eventId: { in: own } }, select: { id: true } })

// ── Kimlik ve yetki ──
const G1 = 'Yetki (IDOR/BOLA)'
const guarded = [`/api/dosya/${transcript.transcriptId}`, `/api/secim/${transcript.eventId}`, `/api/butce/${transcript.eventId}`, `/api/hakedis/${transcript.eventId}`, `/api/yoklama/${transcript.eventId}`, `/api/yoklama-kodu/${training.id}`, '/api/istatistik?bicim=csv']
for (const path of guarded) {
  const name = path.split('/')[2]!.split('?')[0]
  const guest = await call(path)
  check(G1, `Oturumsuz istek: /api/${name}`, guest.status === 401, guest.status)
  for (const [label, token] of [['katılımcı', participant], ['jüri', judge], ['aday', applicant]] as const) {
    const r = await call(path, { as: token })
    check(G1, `${label} yetkisiz ister: /api/${name}`, [403, 404].includes(r.status), r.status)
  }
}
for (const path of guarded.slice(1)) { const r = await call(path, { as: organizer }); check(G1, `Karşı denetim, yetkili organizatör açabilir: /api/${path.split('/')[2]!.split('?')[0]}`, r.status === 200, r.status) }
const owner = await call(guarded[0]!, { as: organizer })
check(G1, 'Yetkili organizatör aynı transkripti açabilir (denetim doğru çalışıyor)', owner.status === 200 && String(owner.headers['content-disposition']).startsWith('attachment'), owner.status)
if (foreign) for (const p of ['secim', 'butce', 'hakedis']) { const r = await call(`/api/${p}/${foreign.id}`, { as: organizer }); check(G1, `Organizatör başka etkinliği ister: /api/${p}`, r.status === 404, r.status) }
for (const path of ['/panel/kullanicilar', '/panel/denetim', '/panel/istatistik', `/panel/basvurular/${transcript.id}`]) { const r = await call(path, { as: participant }); check(G1, `Katılımcı yönetim sayfasını açar: ${path.split('/').slice(0, 3).join('/')}`, r.status === 404 || !/Kullanıcılar<\/h1>|Denetim kaydı<\/h1>|İstatistikler<\/h1>|Başvuru bilgileri<\/h2>/.test(r.body), r.status) }
const forged = await call('/api/verilerim', { as: 'A'.repeat(43) })
check(G1, 'Uydurma oturum çerezi', forged.status === 401, forged.status)

// ── CSRF ──
const G2 = 'CSRF ve istek kaynağı'
for (const name of ['transkript', 'materyal', 'paylasim', 'oyun-surumu', 'oyun-gorseli', 'takim-gorseli', 'sponsor-logo', 'etkinlik-gorseli', 'parca']) {
  const bad = await call(`/api/${name}`, { as: organizer, method: 'POST', headers: { Origin: 'https://kotu.example', 'Content-Type': 'text/plain' }, body: 'x' })
  const none = await call(`/api/${name}`, { as: organizer, method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: 'x' })
  check(G2, `Başka siteden gönderim: /api/${name}`, bad.status === 403 && none.status === 403, `${bad.status}, ${none.status}`)
}
const sub = await call('/api/paylasim', { as: organizer, method: 'POST', headers: { Origin: GAMES.origin, 'Content-Type': 'text/plain' }, body: 'x' })
check(G2, 'Oyun adresinden ana siteye gönderim', sub.status === 403, sub.status)
const cron = await call('/api/cron', { method: 'POST' }), cronBad = await call('/api/cron', { method: 'POST', headers: { Authorization: 'Bearer yanlis' } })
check(G2, 'Zamanlayıcı anahtarsız ve yanlış anahtarla', cron.status === 403 && cronBad.status === 403, `${cron.status}, ${cronBad.status}`)

// ── Enjeksiyon ──
const G3 = 'Enjeksiyon ve XSS'
const probe = `"><script>window.x=1</script>`
for (const path of ['/etkinlikler?q=', '/oyunlar?q=', '/belge/', '/giris?durum=']) { const r = await call(path + encodeURIComponent(probe)); check(G3, `Betik yansıtma: ${path}`, r.status < 500 && !r.body.includes(probe), r.status) }
for (const q of [`' OR '1'='1`, `'; DROP TABLE "User";--`, `1 UNION SELECT "passwordHash" FROM "User"`]) { const r = await call(`/panel/basvurular?q=${encodeURIComponent(q)}`, { as: admin }); check(G3, `SQL metni: ${q.slice(0, 24)}`, r.status === 200 && !r.body.includes('argon2'), r.status) }
for (const id of ['1', '../../.env', '..%2f..%2f.env', `${transcript.transcriptId}'`]) { const r = await call(`/api/dosya/${id}`, { as: admin }); check(G3, `Bozuk dosya kimliği: ${id.slice(0, 16)}`, r.status === 404 && !r.body.includes('DATABASE_URL'), r.status) }

// ── Başlıklar ──
const G4 = 'Güvenlik başlıkları ve çerez'
const home = await call('/'), again = await call('/')
const csp = String(home.headers['content-security-policy'])
check(G4, 'CSP: betikler yalnızca tek kullanımlık nonce ile çalışır', /script-src 'self' 'nonce-[^']+' 'strict-dynamic'/.test(csp) && !/script-src[^;]*unsafe/.test(csp), 'nonce var, unsafe yok')
check(G4, 'CSP nonce her istekte değişir', csp !== again.headers['content-security-policy'], 'farklı')
for (const [h, v] of [['x-frame-options', 'DENY'], ['x-content-type-options', 'nosniff'], ['cross-origin-opener-policy', 'same-origin'], ['cross-origin-resource-policy', 'same-origin'], ['referrer-policy', 'strict-origin-when-cross-origin']] as const) check(G4, h, home.headers[h] === v, home.headers[h])
check(G4, 'strict-transport-security', /max-age=\d{8}/.test(String(home.headers['strict-transport-security'])), home.headers['strict-transport-security'])
check(G4, 'Sunucu yazılımı ilan edilmez', !home.headers['x-powered-by'] && !home.headers.server, 'başlık yok')
const personal = await call('/api/verilerim', { as: applicant })
check(G4, 'Kişisel yanıt önbelleğe alınmaz', personal.status === 200 && String(personal.headers['cache-control']).includes('no-store'), personal.headers['cache-control'])

// ── Oyun yalıtımı ve hata ──
const G5 = 'Oyun yalıtımı ve hata mesajları'
const playMain = await call('/oyna/x/index.html'), panelGames = await call('/panel', { host: GAMES.host, as: admin }), apiGames = await call('/api/verilerim', { host: GAMES.host, as: admin })
check(G5, 'Oyun dosyası ana adresten açılmaz', playMain.status === 404, playMain.status)
check(G5, 'Panel ve API oyun adresinden açılmaz', panelGames.status === 404 && apiGames.status === 404, `${panelGames.status}, ${apiGames.status}`)
const broken = await call('/api/transkript', { as: applicant, method: 'POST', headers: { Origin: BASE.origin, 'Content-Type': 'multipart/form-data; boundary=x' }, body: 'bozuk' })
check(G5, 'Bozuk istek iç ayrıntı sızdırmaz', broken.status === 422 && !/at |node_modules|Error:|prisma/i.test(broken.body), `${broken.status} ${broken.body.slice(0, 80)}`)

// ── İstek yağmuru: en sonda, çünkü oturumu bir dakika kapatır ──
const G6 = 'İstek sınırı'
const burst = await Promise.all(Array.from({ length: 6 }, async () => { let blocked = 0; for (let i = 0; i < 110; i++) if ((await call('/api/yok', { as: judge })).status === 429) blocked++; return blocked }))
const other = await call('/api/verilerim', { as: applicant })
check(G6, '660 hızlı istekten 600 sonrası 429 alır', burst.reduce((a, b) => a + b, 0) >= 50, `${burst.reduce((a, b) => a + b, 0)} istek durduruldu`)
check(G6, 'Aynı ağdaki başka kişi etkilenmez', other.status === 200, other.status)

const { sha256 } = await import('../src/server/crypto')
await db.session.updateMany({ where: { tokenHash: { in: ids.map(sha256) } }, data: { revokedAt: new Date() } })
const closed = await call('/api/verilerim', { as: applicant })
check(G1, 'Kapatılan oturum hemen geçersiz olur', closed.status === 401, closed.status)

const failed = results.filter((r) => !r.ok)
const groups = [...new Set(results.map((r) => r.group))]
writeFileSync('docs/guvenlik-test-raporu.md', `# Güvenlik test raporu

Bu dosyayı \`npm run guvenlik\` üretir; elle düzenlenmez. Çalışan üretim derlemesine karşı, demo verisiyle koşulur.

Son çalıştırma: ${new Intl.DateTimeFormat('tr', { dateStyle: 'long', timeStyle: 'short', timeZone: 'Europe/Istanbul' }).format(new Date())}. Sonuç: ${results.length} denetimin ${results.length - failed.length} tanesi geçti${failed.length ? `, ${failed.length} tanesi kaldı` : ''}.
${groups.map((g) => `\n## ${g}\n\n| Denetim | Görülen | Sonuç |\n| --- | --- | --- |\n${results.filter((r) => r.group === g).map((r) => `| ${r.name.replaceAll('|', '\\|')} | ${r.seen.replaceAll('|', '\\|')} | ${r.ok ? 'Geçti' : '**Kaldı**'} |`).join('\n')}\n`).join('')}`)
console.log(`${results.length} denetim, ${failed.length} başarısız`)
for (const f of failed) console.log('KALDI', f.group, '|', f.name, '|', f.seen)
await db.$disconnect()
process.exit(failed.length ? 1 : 0)
