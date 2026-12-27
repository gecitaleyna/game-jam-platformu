/**
 * Eşzamanlı kullanım ve hız testi: npm run yuk   (önce npm run build)
 * Kendi geçici veritabanını, deposunu ve üretim sunucusunu kurar; gerçek HTTP istekleri gönderir ve docs/yuk-testi.md yazar.
 */
import 'dotenv/config'
import { randomBytes, randomInt } from 'node:crypto'
import { writeFileSync } from 'node:fs'
import { Agent, request } from 'node:http'
import os from 'node:os'
import { zipSync } from 'fflate'
import { start } from '../tests/e2e/ortam'

const PEOPLE = 200, PORT = 3300
/** Dar bellek süreleri uzatır; sonucu okuyan bilsin. */
const freeGb = (os.freemem() / 1024 ** 3).toFixed(1).replace('.', ',')
const site = await start({ port: PORT })
process.on('uncaughtException', (e) => { console.error(e); void site.stop().finally(() => process.exit(1)) })
Object.assign(process.env, site.env)
const { db } = await import('../src/server/db')
const { createSession } = await import('../src/modules/auth/service')

const agent = new Agent({ keepAlive: true, maxSockets: 256 })
type Reply = { status: number; body: string; ms: number }
/** Her kişi ayrı adresten gelir: istek sınırı bir kişiyi durdurur, kalabalığı değil. */
const call = (path: string, o: { as?: string; ip?: string; body?: Buffer; type?: string } = {}) =>
  new Promise<Reply>((resolve, reject) => {
    const t = performance.now()
    const r = request({ agent, host: '127.0.0.1', port: PORT, path, method: o.body ? 'POST' : 'GET', headers: { Host: `localhost:${PORT}`, Origin: site.url, 'x-real-ip': o.ip ?? '10.0.0.1', ...(o.as && { Cookie: `__Host-oturum=${o.as}` }), ...(o.body && { 'Content-Type': o.type!, 'Content-Length': o.body.length }) } }, (res) => {
      const parts: Buffer[] = []
      res.on('data', (d: Buffer) => parts.push(d)).on('end', () => resolve({ status: res.statusCode!, body: Buffer.concat(parts).toString(), ms: performance.now() - t }))
    })
    r.setTimeout(60_000, () => r.destroy(new Error('zaman aşımı'))).on('error', reject)
    r.end(o.body)
  })
const multipart = async (fields: Record<string, string>, file?: { name: string; type: string; data: Uint8Array }) => {
  const form = new FormData()
  for (const [k, v] of Object.entries(fields)) form.set(k, v)
  if (file) form.set('dosya', new Blob([Buffer.from(file.data)], { type: file.type }), file.name)
  const packed = new Response(form)
  return { type: packed.headers.get('content-type')!, body: Buffer.from(await packed.arrayBuffer()) }
}

type Row = { name: string; count: number; at: number; p50: number; p95: number; max: number; perSecond: number; errors: number }
const rows: Row[] = [], checks: { name: string; want: string; seen: string; ok: boolean }[] = []
const check = (name: string, want: unknown, seen: unknown) => checks.push({ name, want: String(want), seen: String(seen), ok: String(want) === String(seen) })
/** count isteği, aynı anda en çok "at" tanesi açık olacak biçimde gönderir. */
async function measure(name: string, count: number, at: number, run: (i: number) => Promise<Reply>) {
  const times: number[] = [], replies: Reply[] = []
  let next = 0, errors = 0
  const t = performance.now()
  await Promise.all(Array.from({ length: at }, async () => { while (next < count) { const i = next++; try { const r = await run(i); replies[i] = r; times.push(r.ms); if (r.status !== 200) errors++ } catch { errors++ } } }))
  const total = (performance.now() - t) / 1000
  times.sort((a, b) => a - b)
  const p = (q: number) => Math.round(times[Math.min(times.length - 1, Math.floor(times.length * q))] ?? 0)
  rows.push({ name, count, at, p50: p(0.5), p95: p(0.95), max: p(1), perSecond: Math.round(count / total), errors })
  console.log(rows.at(-1))
  return replies
}

const event = await db.event.findUniqueOrThrow({ where: { slug: 'game-jam-3-2026' } })
const session = async (id: string) => (await createSession(id, 'yuk-testi')).token
const demo = async (name: string) => session((await db.user.findUniqueOrThrow({ where: { email: `${name}@example.test` } })).id)
const people = await Promise.all(Array.from({ length: PEOPLE }, async (_, i) => {
  const user = await db.user.create({ data: { email: `yuk${i}@ogr.balikesir.edu.tr`, name: `Yük Testi ${i}`, status: 'ACTIVE', emailVerifiedAt: new Date() } })
  return { id: user.id, token: await session(user.id), ip: `10.1.${i >> 8}.${i & 255}`, no: `2031${String(i).padStart(8, '0')}` }
}))
const organizer = await demo('organizator')

// ── Okuma ──
await Promise.all(['/', '/etkinlikler', '/panel/basvurular'].map((p) => call(p, { as: organizer })))
for (const [name, path] of [['Açılış sayfası', '/'], ['Etkinlik sayfası', '/etkinlik/game-jam-3-2026'], ['Geçen yılın oyunları', '/etkinlik/game-jam-2-2025/oyunlar']] as const) await measure(name, 400, 50, (i) => call(path, { ip: people[i % PEOPLE]!.ip }))
await measure('Başvuru formu, giriş yapmış', 400, 50, (i) => call('/panel/basvurum', { as: people[i % PEOPLE]!.token, ip: people[i % PEOPLE]!.ip }))
await measure('Başvuru listesi, organizatör', 200, 20, (i) => call(`/panel/basvurular?q=${i % 9}`, { as: organizer, ip: `10.2.0.${i % 200}` }))

// ── 200 kişi aynı anda başvurur ──
const pdf = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\n%%EOF')
const files = await measure('Transkript yükleme', PEOPLE, 100, async (i) => call('/api/transkript', { as: people[i]!.token, ip: people[i]!.ip, ...(await multipart({ eventId: event.id }, { name: 'transkript.pdf', type: 'application/pdf', data: pdf })) }))
const department = await db.department.findFirstOrThrow({ where: { active: true } })
const required = await db.formField.findMany({ where: { eventId: event.id, required: true, active: true } })
const unescape = (s: string) => s.replaceAll('&quot;', '"').replaceAll('&#x27;', "'").replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&')
/** Tarayıcıda JavaScript kapalıyken gönderilecek formun aynısı; Server Action'ın kimliği sayfadan okunur. */
const forms = await Promise.all(people.map(async (p, i) => {
  const { body } = await call('/panel/basvurum', { as: p.token, ip: p.ip })
  const block = body.split('<form').find((f) => f.includes('name="transcriptId"')) ?? ''
  const hidden = Object.fromEntries([...block.matchAll(/<input type="hidden" name="(\$ACTION[^"]*)"(?: value="([^"]*)")?/g)].map((m) => [m[1]!, unescape(m[2] ?? '')]))
  return multipart({ ...hidden, eventId: event.id, transcriptId: (JSON.parse(files[i]!.body) as { id: string }).id, fullName: `Yük Testi ${i}`, studentNo: p.no, phone: '0532 111 22 33', departmentId: department.id, classYear: '3', gpa: '3,10', category: i % 3 ? 'PROGRAMMER' : 'DESIGNER', aydinlatma: '1', ...Object.fromEntries(required.map((f) => [`alan_${f.key}`, f.options[0] ?? 'Yanıt'])) })
}))
await measure('Başvuru gönderme, hepsi aynı anda', PEOPLE, PEOPLE, (i) => call('/panel/basvurum', { as: people[i]!.token, ip: people[i]!.ip, ...forms[i]! }))
const mine = { userId: { in: people.map((p) => p.id) } }
check('200 kişinin başvurusu kaydedildi', PEOPLE, await db.application.count({ where: { ...mine, status: 'SUBMITTED' } }))
check('Kişi başına tek onay e-postası kuyruğa girdi', PEOPLE, await db.emailOutbox.count({ where: { recipient: { startsWith: 'yuk' } } }))

// ── Aynı kişi 20 kez aynı anda ──
const before = await db.application.findFirstOrThrow({ where: { userId: people[0]!.id } })
await Promise.all(Array.from({ length: 20 }, () => call('/panel/basvurum', { as: people[0]!.token, ip: people[0]!.ip, ...forms[0]! })))
const after = await db.application.findMany({ where: { userId: people[0]!.id } })
check('Aynı kişiden aynı anda 20 gönderim: tek başvuru, değişmedi', `1, ${+before.submittedAt!}`, `${after.length}, ${+after[0]!.submittedAt!}`)

// ── Son yere iki değil elli kişi ──
const { renewInvitation, respondInvitation } = await import('../src/modules/selection/service')
const last = await db.event.create({ data: { slug: 'yuk-son-yer', year: 2031, name: 'Son yer', summary: '-', description: '-', location: '-', contactEmail: 'a@example.test', status: 'PUBLISHED', programmerQuota: 1, designerQuota: 1, theme: {}, applicationOpens: new Date(Date.now() - 9e8), applicationCloses: new Date(Date.now() - 1e8), campStarts: new Date(Date.now() + 1e8), campEnds: new Date(Date.now() + 2e8), jamStarts: new Date(Date.now() + 3e8), jamEnds: new Date(Date.now() + 4e8), resultsAt: new Date(Date.now() + 5e8), selectionPublishedAt: new Date() } })
const invited = await Promise.all(people.slice(0, 50).map(async (p) => {
  const app = await db.application.create({ data: { userId: p.id, eventId: last.id, status: 'SUBMITTED', category: 'PROGRAMMER', submittedAt: new Date(), fullName: 'Yük Testi', studentNo: p.no, phone: '+905321112233', departmentId: department.id, classYear: 3, gpa: 3, noticeVersion: 1, transcriptId: (await db.storedFile.create({ data: { ownerId: p.id, eventId: last.id, kind: 'TRANSCRIPT', storageKey: `transkript/${crypto.randomUUID()}`, originalName: 't.pdf', mime: 'application/pdf', size: 1, sha256: '-' } })).id } })
  // Süresi dolmuş davet: organizatör yeniden yer verirse yarış başlar.
  return { userId: p.id, id: (await db.invitation.create({ data: { applicationId: app.id, eventId: last.id, category: 'PROGRAMMER', status: 'PENDING', expiresAt: new Date(Date.now() - 1000) } })).id }
}))
const boss = await db.user.findUniqueOrThrow({ where: { email: 'organizator@example.test' } })
await db.roleAssignment.create({ data: { userId: boss.id, role: 'ORGANIZER', eventId: last.id } })
const actor = { ...boss, roles: [{ role: 'ORGANIZER' as const, eventId: last.id }] }
const given = (await Promise.allSettled(invited.map((x) => renewInvitation(actor, x.id)))).filter((r) => r.status === 'fulfilled').length
check(`Tek yer aynı anda ${invited.length} adaya verilmek istendi: yalnızca biri yer aldı`, 1, given)
await Promise.allSettled(invited.map((x) => respondInvitation(x.userId, x.id, 'ACCEPT')))
check(`${invited.length} aday aynı anda katılımı onayladı: kontenjan aşılmadı`, 1, await db.invitation.count({ where: { eventId: last.id, status: 'ACCEPTED' } }))

// ── Aynı anda oyun teslimi ──
const jam = await db.event.findUniqueOrThrow({ where: { slug: 'gece-jami-2026' } })
// Oyun sayfası olmayan takımlara da sayfa aç ki bütün takımlar yarışsın.
for (const t of await db.team.findMany({ where: { eventId: jam.id, game: null }, include: { members: true } })) {
  const cover = await db.storedFile.create({ data: { ownerId: t.members[0]!.userId, eventId: jam.id, kind: 'GAME_COVER', storageKey: `gorsel/${crypto.randomUUID()}`, originalName: 'kapak.webp', mime: 'image/webp', size: 1, sha256: '-' } })
  await db.game.create({ data: { teamId: t.id, eventId: jam.id, slug: `yuk-${t.number}`, title: `Oyun ${t.number}`, description: '-', genre: '-', engine: '-', instructions: '-', coverId: cover.id } })
}
const teams = await db.team.findMany({ where: { eventId: jam.id, game: { coverId: { not: null } } }, include: { members: true, game: { include: { versions: true } } } })
const PART = 3.5 * 1024 * 1024
const zip = Buffer.from(zipSync({ 'index.html': new TextEncoder().encode('<!doctype html><title>Oyun</title>'), 'veri.bin': new Uint8Array(randomBytes(8 * 1024 * 1024)) }, { level: 0 }))
const deliveries = await Promise.all(teams.flatMap((team) => [0, 1].map(async (k) => ({ team, ip: `10.3.${team.number}.${k}`, token: await session(team.members[k % team.members.length]!.userId) }))))
await measure(`Oyun teslimi, ${Math.round(zip.length / 1024 / 1024)} MB, takım başına aynı anda 2 kişi`, deliveries.length, deliveries.length, async (i) => {
  const d = deliveries[i]!, id = crypto.randomUUID(), parts = Math.ceil(zip.length / PART), t = performance.now()
  for (let n = 0; n < parts; n++) { const r = await call(`/api/parca?yukleme=${id}&sira=${n}`, { as: d.token, ip: d.ip, body: zip.subarray(n * PART, (n + 1) * PART), type: 'application/octet-stream' }); if (r.status !== 200) return r }
  const r = await call('/api/oyun-surumu', { as: d.token, ip: d.ip, ...(await multipart({ teamId: d.team.id, notes: 'Yük testi', downloadUrl: '', parcalar: JSON.stringify([{ id, name: 'oyun.zip', size: zip.length, parts }]) })) })
  return { ...r, ms: performance.now() - t }
})
const versions = await db.gameVersion.findMany({ where: { notes: 'Yük testi' }, select: { gameId: true, number: true } })
check('Bütün teslimler kaydedildi', deliveries.length, versions.length)
check('Sürüm numaraları çakışmadı', versions.length, new Set(versions.map((v) => `${v.gameId}.${v.number}`)).size)

const failed = checks.filter((c) => !c.ok).length + rows.filter((r) => r.errors).length
const cpu = os.cpus()[0]!.model.replace(/\s+/g, ' ').trim()
writeFileSync('docs/yuk-testi.md', `# Eşzamanlı kullanım ve hız testi

Bu dosyayı \`npm run yuk\` üretir; elle düzenlenmez. Test her seferinde sıfırdan veritabanı kurar, üretim derlemesini çalıştırır ve gerçek HTTP istekleri gönderir. Sunucu, veritabanı ve istekleri gönderen program aynı bilgisayardadır; internet gecikmesi yoktur.

Son çalıştırma: ${new Intl.DateTimeFormat('tr', { dateStyle: 'long', timeStyle: 'short', timeZone: 'Europe/Istanbul' }).format(new Date())}. Bilgisayar: ${cpu}, ${os.cpus().length} iş parçacığı, ${Math.round(os.totalmem() / 2 ** 30)} GB bellek, test başlarken ${freeGb} GB boş. Tek sunucu süreci.

## Süreler

Süreler milisaniyedir. p95: isteklerin %95'i bu süreden kısa sürdü.

| İstek | Toplam | Aynı anda | p50 | p95 | En uzun | İstek/sn | Hata |
| --- | --- | --- | --- | --- | --- | --- | --- |
${rows.map((r) => `| ${r.name} | ${r.count} | ${r.at} | ${r.p50} | ${r.p95} | ${r.max} | ${r.perSecond} | ${r.errors} |`).join('\n')}

## Veri doğru kaldı mı?

| Denetim | Beklenen | Görülen | Sonuç |
| --- | --- | --- | --- |
${checks.map((c) => `| ${c.name} | ${c.want.split(', ')[0]} | ${c.seen.split(', ')[0]} | ${c.ok ? 'Geçti' : '**Kaldı**'} |`).join('\n')}
`)
console.log(checks, failed ? `${failed} sorun` : 'Hepsi geçti')
agent.destroy()
await db.$disconnect()
await site.stop()
process.exit(failed ? 1 : 0)
