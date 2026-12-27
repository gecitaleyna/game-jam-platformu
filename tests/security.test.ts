import { randomUUID } from 'node:crypto'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { strToU8, zipSync } from 'fflate'
import sharp from 'sharp'
import { describe, expect, it } from 'vitest'
import { getApplicationFor, listApplications, listFilterSchema } from '@/modules/application/queries'
import { readFileFor, uploadTranscript } from '@/modules/application/service'
import { createSession, findSession, login, register, requestReset, revokeOthers, revokeSession } from '@/modules/auth/service'
import { isGuessable } from '@/modules/auth/strength'
import { uploadMaterial } from '@/modules/camp/training'
import { openPackage } from '@/modules/game/package'
import { ACTION_LABEL, GROUPS } from '@/modules/security/labels'
import { listLog, logFilterSchema } from '@/modules/security/log'
import { audit } from '@/server/audit'
import { createBurstLimit } from '@/server/burst'
import { hashPassword } from '@/server/crypto'
import { db } from '@/server/db'
import { toWebp } from '@/server/image'
import { assertSafePdf } from '@/server/pdf-check'
import { MATRIX, PERMISSIONS, ROLE_LABEL } from '@/server/permissions'
import { assertSpace, OWNER_LIMIT_MB } from '@/server/quota'
import { storage } from '@/server/storage'
import { makeCamp, makeEvent, makeSelection, makeTraining, makeUser, PDF } from './helpers'

const EICAR = ['EICAR-STANDARD', 'ANTIVIRUS-TEST-FILE'].join('-')
const walk = (dir: string): string[] => readdirSync(dir).flatMap((n) => { const p = path.join(dir, n); return statSync(p).isDirectory() ? (n === 'generated' ? [] : walk(p)) : [p] })
const sources = walk('src').filter((f) => /\.tsx?$/.test(f)).map((f) => ({ f, text: readFileSync(f, 'utf8') }))

describe('parola ve oturum', () => {
  it('kolay tahmin edilen parolayı ve kişinin kendi bilgisini reddeder', async () => {
    for (const p of ['password1234', 'aaaaaaaaaaaa', '123456789012', 'qwertyuiop12', 'Balikesir2026', 'ŞİFRE1234567']) expect(isGuessable(p), p).toBe(true)
    expect(isGuessable('zeynepkaya2026', ['Zeynep Kaya'])).toBe(true)
    for (const p of ['mavi-kedi-gece-9', 'uzun-bir-parola-1', 'zeynep-tohum-ekti']) expect(isGuessable(p, ['Zeynep Kaya']), p).toBe(false)
    await expect(register({ name: 'Ali Veli', email: `${randomUUID()}@ogr.test.edu.tr`, parola: 'password1234' }, randomUUID())).rejects.toMatchObject({ fields: { parola: expect.any(String) } })
  })
  it('kayıt ve sıfırlama, e-postanın kayıtlı olduğunu belli etmez', async () => {
    const user = await makeUser([], 'x')
    const fresh = `${randomUUID()}@ogr.test.edu.tr`
    const answers = [user.email, fresh].map((email) => register({ name: 'Ali Veli', email, parola: 'mavi-kedi-gece-9' }, randomUUID()))
    expect(await Promise.all(answers)).toEqual([undefined, undefined])
    expect(await Promise.all([user.email, `${randomUUID()}@ogr.test.edu.tr`].map((e) => requestReset(e, randomUUID())))).toEqual([undefined, undefined])
    // Fark yalnızca adresin sahibine giden e-postadadır.
    expect(await db.emailOutbox.count({ where: { recipient: user.email, subject: 'Bu e-postayla zaten hesabın var' } })).toBe(1)
  })
  it('hatalı giriş hesap sahibine bağlı yazılır, olmayan adres yazılmaz', async () => {
    const user = await makeUser([], await hashPassword('uzun-bir-parola-1'))
    await expect(login(user.email, 'yanlis', randomUUID())).rejects.toThrow()
    expect(await db.auditLog.findFirst({ where: { entityId: user.id, action: 'oturum.basarisiz' } })).toMatchObject({ actorId: null, data: null })
  })
  it('başkasının oturumu kapatılamaz; diğerleri kapatılınca yalnızca bu cihaz kalır', async () => {
    const [a, b] = [await makeUser(), await makeUser()]
    const [here, there, foreign] = [await createSession(a.id, null), await createSession(a.id, null), await createSession(b.id, null)]
    await revokeSession(a.id, (await findSession(foreign.token))!.id)
    expect(await findSession(foreign.token)).not.toBeNull()
    expect(await revokeOthers(a.id, (await findSession(here.token))!.id)).toBe(1)
    expect([!!(await findSession(here.token)), !!(await findSession(there.token))]).toEqual([true, false])
  })
})

describe('nesne düzeyinde yetki', () => {
  it('başka etkinliğin organizatörü başvuruya ve transkripte ulaşamaz', async () => {
    const s = await makeSelection(1)
    const foreign = await makeUser([{ role: 'ORGANIZER', eventId: (await makeEvent()).id }])
    const app = await db.application.findUniqueOrThrow({ where: { id: s.people[0]!.id } })
    expect(await getApplicationFor(foreign.roles, app.id)).toBeNull()
    expect((await listApplications(foreign.roles, listFilterSchema.parse({ etkinlik: s.event.id }))).total).toBe(0)
    for (const who of [foreign, await makeUser()]) await expect(readFileFor(who, app.transcriptId!)).rejects.toMatchObject({ status: 404 })
    await expect(readFileFor(s.organizer, app.transcriptId!)).resolves.toMatchObject({ mime: 'application/pdf' })
  })
  it('arama kutusundaki SQL metni veri olarak işlenir', async () => {
    const s = await makeSelection(1)
    for (const q of ["' OR 1=1 --", "'; DROP TABLE \"User\"; --", '\\']) expect((await listApplications(s.organizer.roles, listFilterSchema.parse({ q }))).total, q).toBe(0)
    expect(await db.user.count({ where: { id: s.organizer.id } })).toBe(1)
  })
})

describe('denetim kaydı', () => {
  it('değiştirilemez ve silinemez; yalnızca iki yılı dolan silinebilir', async () => {
    const row = await audit({ actorId: null, action: 'hesap.acildi', entity: 'User', entityId: randomUUID() })
    await expect(db.auditLog.update({ where: { id: row.id }, data: { action: 'x.y' } })).rejects.toThrow()
    await expect(db.auditLog.delete({ where: { id: row.id } })).rejects.toThrow()
    const old = await db.auditLog.create({ data: { action: 'hesap.acildi', entity: 'User', entityId: randomUUID(), createdAt: new Date(Date.now() - 800 * 86_400_000) } })
    await expect(db.auditLog.delete({ where: { id: old.id } })).resolves.toBeTruthy()
  })
  it('organizatör yalnızca kendi etkinliğini görür, katılımcı hiçbirini', async () => {
    const [a, b] = [await makeCamp(1), await makeCamp(1)]
    for (const c of [a, b]) await audit({ actorId: c.organizer.id, eventId: c.event.id, action: 'egitim.eklendi', entity: 'Training', entityId: randomUUID() })
    const all = await listLog(a.organizer.roles, logFilterSchema.parse({}))
    expect(new Set(all!.rows.map((r) => r.eventId))).toEqual(new Set([a.event.id]))
    expect((await listLog(a.organizer.roles, logFilterSchema.parse({ etkinlik: b.event.id })))!.total).toBe(0)
    expect(await listLog(a.people[0]!.roles, logFilterSchema.parse({}))).toBeNull()
    const admin = await makeUser([{ role: 'SYSTEM_ADMIN', eventId: null }])
    expect((await listLog(admin.roles, logFilterSchema.parse({ etkinlik: b.event.id, konu: 'kamp' })))!.total).toBe(1)
  })
  it('koddaki her işlemin okunur adı ve süzgeç grubu var', () => {
    const areas = Object.values(GROUPS).flatMap((g) => g.of as readonly string[])
    const used = new Set(sources.filter((s) => !s.f.endsWith('labels.ts')).flatMap((s) => [...s.text.matchAll(new RegExp(`'((?:${areas.join('|')})\\.[a-z_]+)'`, 'g'))].map((m) => m[1]!)).filter((a) => !/\.(pdf|zip)$/.test(a)))
    expect(used.size).toBeGreaterThan(100)
    expect([...used].filter((a) => !ACTION_LABEL[a])).toEqual([])
    expect(Object.keys(ACTION_LABEL).filter((a) => !areas.includes(a.split('.')[0]!))).toEqual([])
  })
})

describe('dosya güvenliği', () => {
  it('zararlı imza, makro ve program taşıyan dosyaları reddeder', async () => {
    const c = await makeCamp(1)
    const t = await makeTraining(c.event.id, c.teacher.id)
    const zip = (files: Record<string, string>) => zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)])), { level: 0 })
    const send = (name: string, data: Uint8Array) => uploadMaterial(c.teacher, t.id, 'Ders', name, data)
    await expect(send('ders.docx', zip({ 'word/document.xml': '<a/>', 'word/vbaProject.bin': 'x' }))).rejects.toThrow('Makro')
    await expect(send('ders.zip', zip({ 'oku.txt': 'a', 'klasor/kur.EXE': 'MZ' }))).rejects.toThrow('çalıştırılabilir')
    await expect(send('ders.zip', zip({ 'a.txt': EICAR }))).rejects.toThrow('zararlı')
    await expect(send('ders.zip', new Uint8Array([0x50, 0x4b, 3, 4, 9, 9]))).rejects.toThrow('açılamadı')
    expect(() => assertSafePdf(new TextEncoder().encode(`%PDF-1.4\n${EICAR}\n%%EOF`))).toThrow('zararlı')
    expect(() => openPackage(zipSync({ 'index.html': strToU8(EICAR.repeat(20)) }, { level: 9 }))).toThrow('zararlı')
    await expect(send('ders.zip', zip({ 'sahne.js': 'let a', 'oku.txt': 'a' }))).resolves.toBeUndefined()
  })
  it('kişi başına alan dolunca yeni dosya yazılmaz', async () => {
    const event = await makeEvent()
    const user = await makeUser()
    await db.storedFile.create({ data: { ownerId: user.id, eventId: event.id, kind: 'POST_VIDEO', storageKey: `test/${randomUUID()}`, originalName: 'a', mime: 'video/mp4', size: OWNER_LIMIT_MB * 1024 * 1024 - 10, sha256: '-' } })
    await expect(uploadTranscript(user, event.id, 'a.pdf', PDF)).rejects.toThrow('alan doldu')
    await expect(assertSpace((await makeUser()).id, event.id, 1000)).resolves.toBeUndefined()
  })
  it('açılınca belleği dolduracak görsel çözülmeden reddedilir', async () => {
    const huge = await sharp({ create: { width: 9000, height: 5000, channels: 3, background: '#fff' } }).png({ compressionLevel: 9 }).toBuffer()
    expect(huge.byteLength).toBeLessThan(1_000_000)
    await expect(toWebp(new Uint8Array(huge), 1600)).rejects.toThrow('geçerli bir görsel')
  })
  it('depo anahtarı klasörün dışına çıkamaz', async () => {
    for (const key of ['../.env', 'a/../../.env', '/etc/passwd', 'a\\b', 'a/b/c']) await expect(async () => storage.get(key)).rejects.toThrow('Geçersiz')
  })
})

describe('istek yağmuru', () => {
  it('sınırı aşanı süre dolana kadar durdurur, bellek dolmaz', () => {
    const limit = createBurstLimit(100)
    expect([1, 2, 3].map(() => limit('a', 2, 1000, 0))).toEqual([0, 0, 1])
    expect(limit('b', 2, 1000, 0)).toBe(0)
    expect(limit('a', 2, 1000, 1001)).toBe(0)
    for (let i = 0; i < 5000; i++) limit(`r${i}`, 1, 1000, 0)
    expect(limit('yeni', 1, 1000, 0)).toBe(0)
  })
})

describe('kaynak kod kuralları', () => {
  it('belgedeki yetki matrisi koddakiyle aynı', () => {
    const doc = readFileSync('docs/yetki-matrisi.md', 'utf8')
    for (const p of PERMISSIONS) expect(doc).toContain(`| \`${p}\` | ${(Object.keys(ROLE_LABEL) as (keyof typeof ROLE_LABEL)[]).map((r) => (MATRIX[r].includes(p) ? 'Evet' : '–')).join(' | ')} |`)
  })
  it('ham SQL yalnızca parametreli yazılır ve gizli değer istemciye gitmez', () => {
    for (const { f, text } of sources) {
      expect(text, f).not.toMatch(/RawUnsafe|\beval\(|new Function\(/)
      if (text.startsWith("'use client'")) expect(text, f).not.toMatch(/process\.env|@\/server\/(db|env|session|storage|mail)'/)
    }
  })
  it('veri değiştiren her API adresi Origin denetler, her API adresi kişiyi doğrular', () => {
    const open = ['cron', 'gorsel', 'oyun-gorseli', 'oyun-surumu', 'paylasim']
    for (const { f, text } of sources.filter((s) => /api[\\/].*route\.ts$/.test(s.f))) {
      const name = f.split(/[\\/]/)[3]!
      if (/export const (POST|PUT|PATCH|DELETE)/.test(text) && name !== 'cron') expect(text, f).toContain('assertSameOrigin(request)')
      expect(/requireUser\(/.test(text) || open.includes(name), f).toBe(true)
    }
  })
})
