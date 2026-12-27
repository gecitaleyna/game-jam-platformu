import { randomUUID } from 'node:crypto'
import sharp from 'sharp'
import { describe, expect, it } from 'vitest'
import { createEvent } from '@/modules/event/admin'
import * as games from '@/modules/game/games'
import * as ann from '@/modules/notify/announcements'
import { listNotifications, openNotification, unreadCount } from '@/modules/notify/inbox'
import { resetTemplate, saveTemplate } from '@/modules/notify/mail-templates'
import { notify } from '@/modules/notify/notify'
import { runReminders } from '@/modules/notify/reminders'
import { announcementSchema, templateSchema } from '@/modules/notify/schema'
import { fill, TEMPLATE_KEYS, templateOf, unknownVars } from '@/modules/notify/templates'
import { db } from '@/server/db'
import { jamming, makeCamp, makeEvent, makeTraining, makeUser, studentNo, winners } from './helpers'

const HOUR = 3_600_000
/** Gönderilmiş başvuruda bütün alanlar doludur; veritabanı eksiğini kabul etmez. */
async function submitted(eventId: string, userId: string) {
  const { departments } = await db.faculty.create({ data: { name: randomUUID(), departments: { create: { name: 'Bilgisayar' } } }, include: { departments: true } })
  const file = await db.storedFile.create({ data: { ownerId: userId, eventId, kind: 'TRANSCRIPT', storageKey: randomUUID(), originalName: 't.pdf', mime: 'application/pdf', size: 1, sha256: '-' } })
  return { eventId, userId, status: 'SUBMITTED' as const, submittedAt: new Date(), fullName: 'Ada', studentNo: studentNo(), phone: '5321112233', departmentId: departments[0]!.id, classYear: 2, gpa: 3, category: 'PROGRAMMER' as const, transcriptId: file.id }
}
const later = (h: number) => new Date(Date.now() + h * HOUR)
const draft = (eventId: string, to: string[], o: Record<string, string> = {}) => announcementSchema.parse({ eventId, title: 'Servis saati', body: 'Servis 08.30’da.', byMail: '1', ...Object.fromEntries(to.map((t) => [`kime_${t}`, '1'])), ...o })
const inbox = async (userId: string) => (await listNotifications(userId, { unread: false, page: 1 })).rows

describe('duyuru', () => {
  it('yalnızca seçilen gruba bir kez gider; iki grupta olan kişi tek bildirim alır', async () => {
    const c = await makeCamp(2)
    await db.roleAssignment.create({ data: { userId: c.people[0]!.id, eventId: c.event.id, role: 'ASSISTANT' } })
    expect(await ann.saveAnnouncement(c.organizer, draft(c.event.id, ['PARTICIPANT', 'ASSISTANT']))).toBe(2)
    expect(await unreadCount(c.people[0]!.id)).toBe(1)
    expect(await unreadCount(c.teacher.id)).toBe(0)
    expect(await db.emailOutbox.count({ where: { eventId: c.event.id } })).toBe(2)
  })

  it('başvuru grubunda taslak başvuru sahibi yoktur', async () => {
    const event = await makeEvent()
    const organizer = await makeUser([{ role: 'ORGANIZER', eventId: event.id }])
    const [sent, unsent] = [await makeUser(), await makeUser()]
    await db.application.create({ data: await submitted(event.id, sent.id) })
    await db.application.create({ data: { eventId: event.id, userId: unsent.id } })
    expect(await ann.saveAnnouncement(organizer, draft(event.id, ['APPLICANT']))).toBe(1)
    expect(await ann.myAnnouncements(sent)).toHaveLength(1)
    expect(await ann.myAnnouncements(unsent)).toHaveLength(0)
  })

  it('planlanan duyuru vaktinden önce görünmez; zamanlayıcı aynı anda çalışsa da bir kez dağıtır', async () => {
    const c = await makeCamp(1)
    expect(await ann.saveAnnouncement(c.organizer, { ...draft(c.event.id, ['PARTICIPANT'], { onEventPage: '1' }), publishAt: later(1) })).toBeNull()
    await ann.runAnnouncements()
    expect([await ann.myAnnouncements(c.people[0]!), await ann.publicAnnouncements(c.event.id), await inbox(c.people[0]!.id)]).toEqual([[], [], []])
    await db.announcement.updateMany({ where: { eventId: c.event.id }, data: { publishAt: later(-1) } })
    await Promise.all([ann.runAnnouncements(), ann.runAnnouncements(), ann.runAnnouncements()])
    expect(await inbox(c.people[0]!.id)).toHaveLength(1)
    expect(await db.emailOutbox.count({ where: { eventId: c.event.id } })).toBe(1)
    expect(await ann.publicAnnouncements(c.event.id)).toHaveLength(1)
  })

  it('dağıtılan duyuru değiştirilemez, geri çekilince bildirimi ve bekleyen e-postası kalkar', async () => {
    const c = await makeCamp(1)
    await ann.saveAnnouncement(c.organizer, draft(c.event.id, ['PARTICIPANT']))
    const { id } = await db.announcement.findFirstOrThrow({ where: { eventId: c.event.id } })
    await expect(ann.saveAnnouncement(c.organizer, { ...draft(c.event.id, ['PARTICIPANT']), announcementId: id })).rejects.toThrow('dağıtıldı')
    await expect(db.announcement.update({ where: { id }, data: { body: 'başka' } })).rejects.toThrow()
    expect(await ann.withdrawAnnouncement(c.organizer, id)).toBe(true)
    expect(await ann.myAnnouncements(c.people[0]!)).toHaveLength(0)
    expect([await db.notification.count({ where: { announcementId: id } }), await db.emailOutbox.count({ where: { eventId: c.event.id } })]).toEqual([0, 0])
  })

  it('başka etkinliğin organizatörü duyuru yazamaz, okuyamaz ve geri çekemez', async () => {
    const [a, b] = [await makeCamp(1), await makeCamp(1)]
    await ann.saveAnnouncement(a.organizer, draft(a.event.id, ['PARTICIPANT']))
    const { id } = await db.announcement.findFirstOrThrow({ where: { eventId: a.event.id } })
    await expect(ann.saveAnnouncement(b.organizer, draft(a.event.id, ['PARTICIPANT']))).rejects.toThrow('bulunamadı')
    await expect(ann.withdrawAnnouncement(b.organizer, id)).rejects.toThrow('bulunamadı')
    expect([await ann.listAnnouncements(b.organizer, a.event.id), await ann.myAnnouncements(b.people[0]!)]).toEqual([[], []])
  })
})

describe('bildirim kutusu', () => {
  it('okunma ilk açılışta yazılır, başkasının bildirimi açılamaz, organizatör okuma sayısını görür', async () => {
    const c = await makeCamp(2)
    await ann.saveAnnouncement(c.organizer, draft(c.event.id, ['PARTICIPANT']))
    const [mine] = await inbox(c.people[0]!.id)
    await expect(openNotification(c.people[1]!.id, mine!.id)).rejects.toThrow('bulunamadı')
    expect(await openNotification(c.people[0]!.id, mine!.id)).toMatch(/^\/panel\/duyurular/)
    const first = (await inbox(c.people[0]!.id))[0]!.readAt
    await openNotification(c.people[0]!.id, mine!.id)
    expect((await inbox(c.people[0]!.id))[0]!.readAt).toEqual(first)
    expect(await ann.listAnnouncements(c.organizer, c.event.id)).toMatchObject([{ total: 2, read: 1 }])
  })
  it('bildirim dış adrese götüremez', async () => {
    const user = await makeUser()
    for (const path of ['https://evil.test', '//evil.test', '/\\evil.test']) await expect(db.notification.create({ data: { userId: user.id, key: randomUUID(), title: 't', body: 'b', path } })).rejects.toThrow()
  })
})

describe('e-posta metinleri', () => {
  it('varsayılan metinlerdeki bütün alanlar tanımlıdır', () => {
    for (const key of TEMPLATE_KEYS) expect([key, unknownVars(key, templateOf(key).subject + templateOf(key).body)]).toEqual([key, []])
  })
  it('kişinin yazdığı ayraçlar yeniden yorumlanmaz', () => {
    expect(fill('{ad}: {soru}', { ad: 'Ada', soru: '{ad} ve $& nedir' })).toBe('Ada: {ad} ve $& nedir')
  })
  it('tanımsız alan ve çok satırlı konu reddedilir', () => {
    const base = { eventId: randomUUID(), key: 'takim', subject: 'Konu', body: 'x' }
    expect(templateSchema.safeParse({ ...base, body: '{parola}' }).error?.issues[0]?.message).toContain('{parola}')
    expect(templateSchema.safeParse({ ...base, subject: 'a\nBcc: b@c.d' }).success).toBe(false)
  })
  it('etkinliğe özel metin kullanılır, bağlantı eklenir, öteki etkinlik etkilenmez, kopyaya taşınır', async () => {
    const [a, b] = [await makeCamp(1), await makeCamp(1)]
    await saveTemplate(a.organizer, { eventId: a.event.id, key: 'yedek', subject: 'Yedektesin {ad}', body: 'Bekle.' })
    for (const c of [a, b]) await db.$transaction((tx) => notify(tx, { event: c.event, template: 'yedek', people: [c.people[0]!], key: 'deneme', path: '/panel' }))
    const mail = (id: string) => db.emailOutbox.findFirstOrThrow({ where: { eventId: id } })
    expect((await mail(a.event.id)).subject).toBe('Yedektesin Deneme Kişi')
    expect((await mail(a.event.id)).body).toMatch(/^Merhaba Deneme Kişi,\n\nBekle\.\n\nAyrıntılar: http.*\/panel$/)
    expect((await mail(b.event.id)).subject).toMatch(/^Yedek listedesin/)
    await expect(saveTemplate(b.organizer, { eventId: a.event.id, key: 'ret', subject: 'x', body: 'x' })).rejects.toThrow('bulunamadı')
    const copy = await createEvent({ ...a.organizer }, { name: 'Kopya', year: 2027, sourceId: a.event.id })
    expect(await db.mailTemplate.count({ where: { eventId: typeof copy === 'string' ? copy : (copy as { id: string }).id } })).toBe(1)
    await resetTemplate(a.organizer, { eventId: a.event.id, key: 'yedek' })
    expect(await db.mailTemplate.count({ where: { eventId: a.event.id } })).toBe(0)
  })
  it('tek kullanımlık bağlantı yalnızca e-postaya yazılır, bildirimde saklanmaz', async () => {
    const c = await makeCamp(1)
    await db.$transaction((tx) => notify(tx, { event: c.event, template: 'davet', people: [c.people[0]!], key: 'd', path: '/panel', vars: { tarih: 'yarın' }, mailUrl: 'http://x/etkinlestir?token=GIZLI' }))
    expect((await db.emailOutbox.findFirstOrThrow({ where: { eventId: c.event.id } })).body).toContain('GIZLI')
    expect(JSON.stringify(await inbox(c.people[0]!.id))).not.toContain('GIZLI')
  })
})

describe('hatırlatmalar', () => {
  const keys = async (eventId: string) => (await db.notification.findMany({ where: { eventId, key: { startsWith: 'hatirlat-' } }, orderBy: { key: 'asc' } })).map((n) => `${n.key.split(':')[0]}`)

  it('taslağı duran adaya son gün bir kez gider, gönderene gitmez; ayar 0 ise gitmez', async () => {
    const event = await makeEvent()
    await db.event.update({ where: { id: event.id }, data: { applicationCloses: later(10) } })
    const [draftOwner, sent] = [await makeUser(), await makeUser()]
    await db.application.create({ data: { eventId: event.id, userId: draftOwner.id } })
    await db.application.create({ data: await submitted(event.id, sent.id) })
    await db.event.update({ where: { id: event.id }, data: { reminderHours: 0 } })
    await runReminders(event.id)
    expect(await keys(event.id)).toEqual([])
    await db.event.update({ where: { id: event.id }, data: { reminderHours: 24 } })
    await runReminders(event.id); await runReminders(event.id)
    expect(await db.notification.findMany({ where: { eventId: event.id }, select: { userId: true } })).toEqual([{ userId: draftOwner.id }])
  })

  it('eğitim hatırlatması katılımcı ve eğitmene gider; saat değişirse yeniden gider', async () => {
    const c = await makeCamp(1, { reminderHours: 24 })
    const t = await makeTraining(c.event.id, c.teacher.id, { from: 300, to: 360 })
    await runReminders(c.event.id); await runReminders(c.event.id)
    expect(await keys(c.event.id)).toEqual(['hatirlat-egitim', 'hatirlat-egitim'])
    await db.training.update({ where: { id: t.id }, data: { startsAt: later(7), endsAt: later(8) } })
    await runReminders(c.event.id)
    expect(await keys(c.event.id)).toHaveLength(4)
  })

  it('teslimi olmayan takıma gider; jüriye yalnızca eksiği varsa gider', async () => {
    const c = await jamming()
    await runReminders(c.event.id)
    // Bitişe iki saat var: yalnızca "son" uyarısı, dört üyeye birer kez.
    expect(await keys(c.event.id)).toEqual(Array(4).fill('hatirlat-teslim'))
    const end = () => db.event.update({ where: { id: c.event.id }, data: { applicationOpens: later(-200), applicationCloses: later(-190), campStarts: later(-90), campEnds: later(-40), jamStarts: later(-30), jamEnds: later(-1), resultsAt: later(5) } })
    const judge = () => db.notification.count({ where: { userId: c.judge.id } })
    await games.saveGame(c.inA, c.page(c.a, [c.inA, c.inA2]))
    await games.setGameImage(c.inA, c.a.id, 'cover', 'k.png', new Uint8Array(await sharp({ create: { width: 8, height: 8, channels: 3, background: '#f00' } }).png().toBuffer()))
    await games.submitVersion(c.inA, { teamId: c.a.id, notes: 'ilk', downloadUrl: 'https://oyun.example/indir' }, null)
    await runReminders(c.event.id)
    expect(await judge()).toBe(0)
    await end()
    await runReminders(c.event.id); await runReminders(c.event.id)
    expect(await judge()).toBe(1)
  })
})

it('aynı duyuru aynı anda iki kez geri çekilemez', async () => {
  const c = await makeCamp(1)
  await ann.saveAnnouncement(c.organizer, draft(c.event.id, ['PARTICIPANT']))
  const { id } = await db.announcement.findFirstOrThrow({ where: { eventId: c.event.id } })
  expect(await winners([ann.withdrawAnnouncement(c.organizer, id), ann.withdrawAnnouncement(c.organizer, id)])).toBe(1)
})
