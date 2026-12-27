import { describe, expect, it, vi } from 'vitest'
import { githubLogin, githubSummary } from '@/modules/application/github'
import { activateAccount } from '@/modules/auth/service'
import { getReviewPanel, getSelectionBoard } from '@/modules/selection/queries'
import { allocate, rankCandidates } from '@/modules/selection/rank'
import { generateList, inviteReserves, placeManually, publishList, renewInvitation, respondInvitation, runInvitationMaintenance, saveReview } from '@/modules/selection/service'
import { toCsv } from '@/server/csv'
import { db } from '@/server/db'
import { sendPendingMail } from '@/server/mail'
import { makeSelection, makeUser, winners } from './helpers'

type Setup = Awaited<ReturnType<typeof makeSelection>>
const score = (s: Setup, i: number, value: number, by = s.organizer) =>
  saveReview(by, { applicationId: s.people[i]!.id, note: '', scores: { [s.criterion.id]: String(value) } })

/** i. aday 10-i puan alır; sıralama kişi sırasıyla aynıdır. */
async function published(count: number, o = {}) {
  const s = await makeSelection(count, o)
  for (let i = 0; i < count; i++) await score(s, i, 10 - i)
  await generateList(s.organizer, s.event.id)
  await publishList(s.organizer, s.event.id)
  return s
}
const invitation = (s: Setup, i: number) => db.invitation.findUnique({ where: { applicationId: s.people[i]!.id } })
const answer = async (s: Setup, i: number, a: 'ACCEPT' | 'DECLINE') => respondInvitation(s.people[i]!.user.id, (await invitation(s, i))!.id, a)
const expire = (s: Setup, i: number) => db.invitation.update({ where: { applicationId: s.people[i]!.id }, data: { expiresAt: new Date(Date.now() - 1000) } })
const isParticipant = (s: Setup, i: number) => db.roleAssignment.count({ where: { userId: s.people[i]!.user.id, role: 'PARTICIPANT', eventId: s.event.id } })

describe('sıralama', () => {
  const base = { category: 'PROGRAMMER' as const, classYear: 1, gpa: 3, submittedAt: new Date(0), previouslyRejected: false }
  const settings = { criteria: [{ id: 'a', weight: 60 }, { id: 'b', weight: 40 }], priorityClasses: [2, 3], classBonus: 5, rejectedBonus: 7 }
  const r = (a: number, b: number) => [{ criterionId: 'a', value: a }, { criterionId: 'b', value: b }]

  it('ağırlıkları, organizatör ortalamasını ve öncelikleri uygular', () => {
    const [x] = rankCandidates([{ ...base, id: 'x', classYear: 3, previouslyRejected: true, reviews: [r(10, 5), r(5, 5)] }], settings)
    expect(x).toMatchObject({ base: 65, classBonus: 5, rejectedBonus: 7, total: 77, rank: 1 })
  })
  it('eşitlikte ortalama, sonra erken başvuru öne geçer; girdi sırası sonucu değiştirmez', () => {
    const list = [
      { ...base, id: '1', reviews: [r(5, 5)] },
      { ...base, id: '2', gpa: 3.5, reviews: [r(5, 5)] },
      { ...base, id: '3', submittedAt: new Date(9), reviews: [r(5, 5)] },
    ]
    expect(rankCandidates(list, settings).map((x) => x.id)).toEqual(['2', '1', '3'])
    expect(rankCandidates([...list].reverse(), settings).map((x) => x.id)).toEqual(['2', '1', '3'])
  })
  it('elle seçilen aday kontenjandan düşer', () => {
    const ranked = rankCandidates(['1', '2', '3'].map((id, i) => ({ ...base, id, reviews: [r(9 - i, 9)] })), settings)
    const rest = allocate(ranked, new Map([['3', 'MAIN']]), { PROGRAMMER: 2, DESIGNER: 0 }, 0)
    expect(rest.map((x) => [x.row.id, x.outcome])).toEqual([['1', 'MAIN'], ['2', 'REJECTED']])
  })
})

describe('puanlama', () => {
  it('organizatör yalnızca kendi puanını yazar ve başkasınınkini önceden göremez', async () => {
    const s = await makeSelection(1)
    const second = await makeUser([{ role: 'ORGANIZER', eventId: s.event.id }])
    await score(s, 0, 9)
    const app = { id: s.people[0]!.id, eventId: s.event.id }
    expect((await getReviewPanel(second.id, app)).others).toBeNull()
    expect((await getSelectionBoard(second.roles, second.id, s.event.id))!.rows[0]).toMatchObject({ hidden: true, rank: 0, total: 0 })
    await score(s, 0, 5, second)
    expect((await getReviewPanel(second.id, app)).others).toMatchObject([{ total: 90 }])
    expect(await db.review.count({ where: { applicationId: app.id } })).toBe(2)
  })
  it('başka etkinliğin organizatörü, aday ve jüri puan veremez', async () => {
    const [s, other] = await Promise.all([makeSelection(1), makeSelection(0)])
    const judge = await makeUser([{ role: 'JUDGE', eventId: s.event.id }])
    for (const u of [other.organizer, judge, s.people[0]!.user]) await expect(score(s, 0, 5, u)).rejects.toThrow('bulunamadı')
    expect(await getSelectionBoard(other.organizer.roles, other.organizer.id, s.event.id)).toBeNull()
  })
  it('sınır dışı puan reddedilir', async () => {
    const s = await makeSelection(1)
    for (const v of [11, -1, 2.5, NaN]) await expect(score(s, 0, v)).rejects.toMatchObject({ code: 'INVALID' })
  })
  it('organizatör kendi başvurusunu puanlayamaz', async () => {
    const s = await makeSelection(1)
    const me = await db.user.update({ where: { id: s.people[0]!.user.id }, data: { roles: { create: { role: 'ORGANIZER', eventId: s.event.id } } }, include: { roles: true } })
    await expect(score(s, 0, 10, me)).rejects.toThrow('Kendi başvurunu')
  })
})

describe('liste', () => {
  it('puanlanmamış aday varken oluşmaz', async () => {
    const s = await makeSelection(2)
    await score(s, 0, 5)
    await expect(generateList(s.organizer, s.event.id)).rejects.toThrow('1 aday henüz puanlanmadı')
  })
  it('asil, yedek ve ret olarak ayrılır; elle seçim gerekçe ister ve yenilemede korunur', async () => {
    const s = await makeSelection(4, { reserveQuota: 1 })
    for (let i = 0; i < 4; i++) await score(s, i, 10 - i)
    await generateList(s.organizer, s.event.id)
    const outcomes = async () => Promise.all(s.people.map(async (p) => (await db.selection.findUnique({ where: { applicationId: p.id } }))!.outcome))
    expect(await outcomes()).toEqual(['MAIN', 'RESERVE', 'REJECTED', 'REJECTED'])
    await expect(placeManually(s.organizer, { applicationId: s.people[3]!.id, outcome: 'MAIN', reason: '' })).rejects.toThrow()
    await placeManually(s.organizer, { applicationId: s.people[3]!.id, outcome: 'MAIN', reason: 'Portfolyosu çok güçlü.' })
    await expect(publishList(s.organizer, s.event.id)).rejects.toThrow('kontenjanı 1, asil listede 2')
    await generateList(s.organizer, s.event.id)
    expect(await outcomes()).toEqual(['RESERVE', 'REJECTED', 'REJECTED', 'MAIN'])
  })
  it('iki kez açıklanamaz, sonrasında puan değişmez', async () => {
    const s = await makeSelection(2)
    await score(s, 0, 5)
    await score(s, 1, 4)
    await generateList(s.organizer, s.event.id)
    expect(await winners([publishList(s.organizer, s.event.id), publishList(s.organizer, s.event.id)])).toBe(1)
    expect(await db.invitation.count({ where: { eventId: s.event.id } })).toBe(1)
    expect(await db.emailOutbox.count({ where: { eventId: s.event.id, dedupeKey: { not: { startsWith: 'basvuru' } } } })).toBe(2)
    await expect(score(s, 0, 10)).rejects.toThrow('açıklandığı')
  })
  it('önceki etkinlikte reddedilen öğrenci numarasından tanınır', async () => {
    const old = await makeSelection(1)
    await score(old, 0, 1)
    await placeManually(old.organizer, { applicationId: old.people[0]!.id, outcome: 'REJECTED', reason: 'Bu yıl yer kalmadı.' })
    await db.event.update({ where: { id: old.event.id }, data: { selectionPublishedAt: new Date(), applicationOpens: new Date(Date.now() - 9e9) } })
    const { studentNo } = await db.application.findUniqueOrThrow({ where: { id: old.people[0]!.id } })
    const s = await makeSelection(2)
    await db.application.update({ where: { id: s.people[1]!.id }, data: { studentNo } })
    const rows = (await getSelectionBoard(s.organizer.roles, s.organizer.id, s.event.id))!.rows
    expect(Object.fromEntries(rows.map((r) => [r.id, r.rejectedBonus]))).toEqual({ [s.people[0]!.id]: 0, [s.people[1]!.id]: 5 })
  })
})

describe('davet', () => {
  it('onay katılımcı yetkisi verir, vazgeçme geri alır ve sıradaki yedeği çağırır', async () => {
    const s = await published(3)
    await answer(s, 0, 'ACCEPT')
    expect(await isParticipant(s, 0)).toBe(1)
    expect(await invitation(s, 1)).toBeNull()
    await answer(s, 0, 'DECLINE')
    expect(await isParticipant(s, 0)).toBe(0)
    expect((await invitation(s, 1))?.status).toBe('PENDING')
    expect(await invitation(s, 2)).toBeNull()
  })
  it('son yer için aynı anda yapılan kabullerden tam olarak biri geçer', async () => {
    const s = await published(3, { programmerQuota: 3, reserveQuota: 0 })
    for (const i of [0, 1, 2]) await expire(s, i)
    // Üç davet de doldu, tek yer kaldı; üç organizatör farklı adaylara aynı anda yer vermek istiyor.
    await db.event.update({ where: { id: s.event.id }, data: { programmerQuota: 1 } })
    const ids = await Promise.all([0, 1, 2].map(async (i) => (await invitation(s, i))!.id))
    expect(await winners(ids.map((id) => renewInvitation(s.organizer, id)))).toBe(1)
    await Promise.allSettled([0, 1, 2].flatMap((i) => [answer(s, i, 'ACCEPT'), answer(s, i, 'ACCEPT')]))
    expect(await db.invitation.count({ where: { eventId: s.event.id, status: 'ACCEPTED' } })).toBe(1)
  })
  it('aynı anda yedek çağıran iki organizatör tek yere iki davet göndermez', async () => {
    const s = await published(4, { autoInvite: false })
    await answer(s, 0, 'DECLINE')
    await Promise.allSettled(Array.from({ length: 5 }, () => inviteReserves(s.organizer, s.event.id)))
    expect(await db.invitation.count({ where: { eventId: s.event.id, status: 'PENDING' } })).toBe(1)
  })
  it('kontenjanı veritabanı da korur', async () => {
    const s = await published(2)
    await expect(db.invitation.create({ data: { applicationId: s.people[1]!.id, eventId: s.event.id, category: 'PROGRAMMER', expiresAt: new Date(Date.now() + 1e6) } })).rejects.toThrow()
  })
  it('süresi dolan davet onaylanamaz, zamanlayıcı yerine yedeği çağırır, yer yoksa yenilenmez', async () => {
    const s = await published(2)
    await expire(s, 0)
    await expect(answer(s, 0, 'ACCEPT')).rejects.toThrow('süresi dolmuş')
    await Promise.all([runInvitationMaintenance(), runInvitationMaintenance()])
    expect((await invitation(s, 0))?.status).toBe('EXPIRED')
    expect((await invitation(s, 1))?.status).toBe('PENDING')
    await expect(renewInvitation(s.organizer, (await invitation(s, 0))!.id)).rejects.toThrow('Boş yer yok')
  })
  it('başkasının daveti yanıtlanamaz', async () => {
    const s = await published(2)
    await expect(respondInvitation(s.people[1]!.user.id, (await invitation(s, 0))!.id, 'ACCEPT')).rejects.toThrow('bulunamadı')
  })
  it('parolasız adaya bir kez kullanılan etkinleştirme bağlantısı gider; e-posta hatası kabulü bozmaz', async () => {
    const s = await makeSelection(1)
    await db.user.update({ where: { id: s.people[0]!.user.id }, data: { passwordHash: null } })
    await score(s, 0, 8)
    await generateList(s.organizer, s.event.id)
    await publishList(s.organizer, s.event.id)
    const where = { eventId: s.event.id, subject: { startsWith: 'Kabul' } }
    const mail = await db.emailOutbox.findFirstOrThrow({ where })
    await sendPendingMail(1, async () => Promise.reject(new Error('SMTP kapalı')), mail.dedupeKey)
    expect(await db.emailOutbox.findFirst({ where })).toMatchObject({ status: 'PENDING', lastError: 'SMTP kapalı' })
    expect((await invitation(s, 0))?.status).toBe('PENDING')
    const token = mail.body.match(/token=(\S+)/)![1]!
    expect(await winners([activateAccount(token, 'yeni uzun parola'), activateAccount(token, 'baska uzun parola')])).toBe(1)
    await answer(s, 0, 'ACCEPT')
  })
})

describe('dış veri', () => {
  it('GitHub adresini sıkı denetler, kesintide hata fırlatmaz', async () => {
    expect(githubLogin('https://github.com/octocat')).toBe('octocat')
    for (const u of ['https://github.com.kotu.example/a', 'https://github.com/..%2f', 'https://169.254.169.254/x', 'bozuk']) expect(githubLogin(u)).toBeNull()
    expect(await githubSummary('octocat', vi.fn().mockRejectedValue(new Error('ağ')))).toEqual({ ok: false, reason: 'ulasilamadi' })
    expect(await githubSummary('octocat', vi.fn().mockImplementation(async () => new Response('{}', { status: 404 })))).toEqual({ ok: false, reason: 'yok' })
  })
  it('CSV hücresi formül olarak çalışmaz', () => {
    expect(toCsv([['=1+1', 'a;b', 'x"y']])).toBe('\uFEFF\'=1+1;"a;b";"x""y"\r\n')
  })
})
