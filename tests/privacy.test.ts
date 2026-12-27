import { randomUUID } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { submitApplication, uploadTranscript } from '@/modules/application/service'
import { login, register } from '@/modules/auth/service'
import { grant, verifyCertificate } from '@/modules/certificate/certificates'
import { setUserActive } from '@/modules/user/service'
import { eraseAccount, GONE } from '@/modules/privacy/erase'
import { exportMyData } from '@/modules/privacy/export'
import { NOTICE_VERSION } from '@/modules/privacy/policy'
import { runRetention } from '@/modules/privacy/retention'
import * as posts from '@/modules/social/posts'
import { postSchema } from '@/modules/social/schema'
import { hashPassword } from '@/server/crypto'
import { db } from '@/server/db'
import { storage } from '@/server/storage'
import { jamming, makeCamp, makeEvent, makeUser, PDF, validForm } from './helpers'

const PASSWORD = 'uzun-bir-parola-1'
const DAY = 86_400_000
const ago = (days: number) => new Date(Date.now() - days * DAY)
const secret = await hashPassword(PASSWORD)

/** Etkinliği, sonuçları `days` gün önce açıklanmış gibi geçmişe taşır. */
const past = (id: string, days: number, extra: object = {}) =>
  db.event.update({ where: { id }, data: { applicationOpens: ago(days + 30), applicationCloses: ago(days + 20), campStarts: ago(days + 10), campEnds: ago(days + 8), jamStarts: ago(days + 5), jamEnds: ago(days + 3), resultsAt: ago(days), ...extra } })

async function applicant() {
  const event = await makeEvent()
  const user = await makeUser([], secret)
  const form = await validForm(user, event.id, { alan_github: 'https://github.com/ornek' })
  const id = await submitApplication(user, event.id, form)
  const file = await db.storedFile.findUniqueOrThrow({ where: { id: form.transcriptId } })
  return { event, user, id, form, file }
}

describe('aydınlatma', () => {
  it('metin gösterilmeden başvuru gönderilemez; gösterilen sürüm saklanır', async () => {
    const event = await makeEvent()
    const user = await makeUser()
    const form = await validForm(user, event.id)
    await expect(submitApplication(user, event.id, { ...form, aydinlatma: '' })).rejects.toMatchObject({ fields: { aydinlatma: expect.any(String) } })
    const id = await submitApplication(user, event.id, form)
    expect((await db.application.findUniqueOrThrow({ where: { id } })).noticeVersion).toBe(NOTICE_VERSION)
  })
})

describe('verilerimi indir', () => {
  it('kendi kayıtları gelir, başkasınınki ve değerlendirme notu gelmez', async () => {
    const a = await applicant()
    const other = await applicant()
    const reviewer = await makeUser([{ role: 'ORGANIZER', eventId: a.event.id }])
    await db.review.create({ data: { applicationId: a.id, reviewerId: reviewer.id, note: 'gizli-degerlendirme' } })
    const text = JSON.stringify(await exportMyData(a.user.id))
    expect(text).toContain(a.form.studentNo)
    expect(text).toContain('https://github.com/ornek')
    for (const hidden of [other.form.studentNo, other.user.email, 'gizli-degerlendirme', secret]) expect(text).not.toContain(hidden)
  })
})

describe('hesap silme', () => {
  it('parola olmadan silinmez', async () => {
    const { user } = await applicant()
    await expect(eraseAccount(user, 'yanlis')).rejects.toMatchObject({ fields: { parola: 'Parola hatalı.' } })
    expect((await db.user.findUniqueOrThrow({ where: { id: user.id } })).anonymizedAt).toBeNull()
  })

  it('görevi, süren yeri ya da ödeme kaydı olan kişi önce organizatöre yönlendirilir', async () => {
    const c = await makeCamp(1)
    for (const who of [c.organizer, c.teacher]) {
      await db.user.update({ where: { id: who.id }, data: { passwordHash: secret } })
      await expect(eraseAccount(who, PASSWORD)).rejects.toThrow('görev aldı')
    }
    const p = c.people[0]!
    await db.user.update({ where: { id: p.id }, data: { passwordHash: secret } })
    await expect(eraseAccount(p, PASSWORD)).rejects.toThrow('yerin var')
  })

  it('süren etkinlikteki başvuru tamamen silinir, dosyası da depodan gider', async () => {
    const { user, id, file } = await applicant()
    await eraseAccount(user, PASSWORD)
    expect(await db.application.findUnique({ where: { id } })).toBeNull()
    await expect(storage.get(file.storageKey)).rejects.toThrow()
    const row = await db.user.findUniqueOrThrow({ where: { id: user.id } })
    expect([row.name, row.status, row.passwordHash]).toEqual([GONE, 'DISABLED', null])
    await expect(login(user.email, PASSWORD, randomUUID())).rejects.toThrow('hatalı')
    await expect(setUserActive((await makeUser()).id, user.id, true)).rejects.toThrow('yeniden açılamaz')
    // Aynı adresle temiz bir hesap açılabilir.
    await register({ name: 'Yeni Kişi', email: user.email, parola: 'bambaska-bir-tohum' }, randomUUID())
    expect(await db.user.count({ where: { email: user.email } })).toBe(1)
  })

  it('arşivlenen etkinlikte sonuç kalır; ad, belge, oyun künyesi ve paylaşım silinir', async () => {
    const j = await jamming()
    const eventId = j.event.id
    const user = j.inA
    const name = `Silinecek ${randomUUID().slice(0, 8)}`
    await db.user.update({ where: { id: user.id }, data: { name, passwordHash: secret } })
    const { id: postId } = await posts.createPost({ ...user, name }, postSchema.parse({ eventId, caption: 'Gece', visibility: 'EVENT', videoUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' }), [])
    const game = await db.game.create({ data: { eventId, teamId: j.a.id, slug: randomUUID(), title: 'Kök', description: 'd', genre: 'Bulmaca', engine: 'Godot', technologies: [], instructions: '-' } })
    await db.gameCredit.create({ data: { gameId: game.id, userId: user.id, name, duty: 'Kod' } })
    const version = await db.gameVersion.create({ data: { gameId: game.id, number: 1, notes: '-', downloadUrl: 'https://example.com/oyun', submittedById: user.id, submittedAt: new Date(), snapshot: { title: 'Kök', credits: [{ userId: user.id, name, duty: 'Kod' }] } } })
    await past(eventId, 3)
    await grant(j.organizer, { eventId, userId: user.id, kind: 'PARTICIPANT', awardId: '', reason: 'Yoklaması olmayan deneme' })
    const certificate = await db.certificate.findFirstOrThrow({ where: { userId: user.id } })
    await db.event.update({ where: { id: eventId }, data: { status: 'ARCHIVED' } })

    await eraseAccount(user, PASSWORD)
    expect((await db.gameCredit.findFirstOrThrow({ where: { gameId: game.id } }))).toMatchObject({ name: GONE, duty: 'Kod' })
    expect((await db.gameVersion.findUniqueOrThrow({ where: { id: version.id } })).snapshot).toMatchObject({ title: 'Kök', credits: [{ name: GONE }] })
    expect(await verifyCertificate(certificate.number)).toMatchObject({ personName: GONE, revokedAt: expect.any(Date) })
    expect(await db.post.findUnique({ where: { id: postId } })).toBeNull()
    expect(await db.teamMember.count({ where: { userId: user.id } })).toBe(1)
    // Silme kapısı yalnızca o işlemde açıktır; belge ve sürüm yeniden değişmez hâle döner.
    await expect(db.certificate.update({ where: { id: certificate.id }, data: { personName: 'Başkası' } })).rejects.toThrow()
    await expect(db.gameVersion.update({ where: { id: version.id }, data: { snapshot: {} } })).rejects.toThrow()
    // Kapı açıkken bile sonuç alanları değiştirilemez.
    await expect(db.$transaction([db.$executeRaw`SET LOCAL app.kvkk_silme = 'on'`, db.gameVersion.update({ where: { id: version.id }, data: { notes: 'x' } })])).rejects.toThrow()
  })
})

describe('saklama süresi', () => {
  it('önce transkript, sonra kişisel alanlar silinir; istatistik ve sonuç kalır', async () => {
    const { event, id, file } = await applicant()
    await past(event.id, 40, { status: 'ARCHIVED', transcriptKeepMonths: 1, personalKeepMonths: 3 })
    await runRetention()
    const half = await db.application.findUniqueOrThrow({ where: { id } })
    expect([half.transcriptId, !!half.transcriptDeletedAt, !!half.fullName]).toEqual([null, true, true])
    await expect(storage.get(file.storageKey)).rejects.toThrow()

    await past(event.id, 120)
    await runRetention()
    const done = await db.application.findUniqueOrThrow({ where: { id }, include: { answers: true, revisions: true } })
    expect(done).toMatchObject({ fullName: null, studentNo: null, phone: null, gpa: null, answers: [], revisions: [], classYear: 2, category: 'PROGRAMMER', status: 'SUBMITTED' })
  })

  it('süresi dolmayan başvuruya ve taze dosyaya dokunmaz; sahipsiz eski dosyayı siler', async () => {
    const { event, user, id } = await applicant()
    const fresh = await makeEvent()
    const orphan = await uploadTranscript(user, fresh.id, 'a.pdf', PDF)
    await db.application.updateMany({ where: { userId: user.id, eventId: fresh.id }, data: { transcriptId: null } })
    const recent = await uploadTranscript(user, fresh.id, 'b.pdf', PDF)
    await db.application.updateMany({ where: { userId: user.id, eventId: fresh.id }, data: { transcriptId: null } })
    await db.storedFile.update({ where: { id: orphan.id }, data: { createdAt: ago(5) } })
    await past(event.id, 300)
    await runRetention()
    expect((await db.application.findUniqueOrThrow({ where: { id } })).transcriptId).not.toBeNull()
    expect(await db.storedFile.findUnique({ where: { id: orphan.id } })).toBeNull()
    expect(await db.storedFile.findUnique({ where: { id: recent.id } })).not.toBeNull()
  })

  it('veritabanı, tarih yazılmadan transkriptin kaybolmasını ve yarım silmeyi reddeder', async () => {
    const { id } = await applicant()
    await expect(db.application.update({ where: { id }, data: { transcriptId: null } })).rejects.toThrow()
    await expect(db.application.update({ where: { id }, data: { anonymizedAt: new Date() } })).rejects.toThrow()
    await expect(db.event.updateMany({ where: { applications: { some: { id } } }, data: { transcriptKeepMonths: 24, personalKeepMonths: 12 } })).rejects.toThrow()
  })
})

describe('görünürlük izni', () => {
  it('etiketlenmeyi kapatan kişi seçilemez ve etiketlenemez', async () => {
    const c = await makeCamp(2)
    const [a, b] = [c.people[0]!, c.people[1]!]
    await db.user.update({ where: { id: b.id }, data: { taggable: false } })
    expect((await posts.tagOptions(a, c.event.id)).people.map((p) => p.id)).not.toContain(b.id)
    await expect(posts.createPost(a, postSchema.parse({ eventId: c.event.id, caption: '', visibility: 'EVENT', people: b.id, videoUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' }), [])).rejects.toThrow('izin veren')
  })

  it('arşivlenen etkinlikte de etiket kaldırılır ve paylaşım silinir, yenisi eklenemez', async () => {
    const c = await makeCamp(2)
    const [a, b] = [c.people[0]!, c.people[1]!]
    const video = { eventId: c.event.id, caption: '', visibility: 'EVENT', videoUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' }
    const { id } = await posts.createPost(a, postSchema.parse({ ...video, people: b.id }), [])
    await db.event.update({ where: { id: c.event.id }, data: { status: 'ARCHIVED' } })
    await posts.untagMe(b, id)
    expect(await db.postPerson.count({ where: { postId: id } })).toBe(0)
    await expect(posts.deletePost(b, id)).rejects.toThrow('kendi paylaşımını')
    await posts.deletePost(a, id)
    expect(await db.post.findUnique({ where: { id } })).toBeNull()
    await expect(posts.createPost(a, postSchema.parse(video), [])).rejects.toThrow('kapalı')
  })
})
