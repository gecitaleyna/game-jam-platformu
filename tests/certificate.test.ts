import { describe, expect, it } from 'vitest'
import { getCertificateBoard, getCertificateFile, getCertificateSample, grant, issueAll, revoke, runCertificates, saveCertificateTemplate, verifyCertificate } from '@/modules/certificate/certificates'
import { DEFAULTS } from '@/modules/certificate/defaults'
import { renderCertificate } from '@/modules/certificate/pdf'
import { cleanNumber, templateSchema } from '@/modules/certificate/schema'
import { createEvent, setEventStatus } from '@/modules/event/admin'
import { db } from '@/server/db'
import { makeCamp, makeTraining, makeUser, winners } from './helpers'

const HOUR = 3_600_000
const ago = (h: number) => new Date(Date.now() - h * HOUR)

/** Bitmiş etkinlik: ilk katılımcı derse gelmiş, ikincisi gelmemiş. */
async function finished(o: { closed?: boolean } = {}) {
  const c = await makeCamp(2)
  const t = await makeTraining(c.event.id, c.teacher.id, { from: -6000, to: -5880 })
  await db.attendance.createMany({ data: c.people.map((p, i) => ({ trainingId: t.id, userId: p.id, status: i ? ('ABSENT' as const) : ('PRESENT' as const), method: 'MANUAL' as const })) })
  await db.training.update({ where: { id: t.id }, data: { attendanceClosedAt: o.closed === false ? null : new Date() } })
  const event = await db.event.update({ where: { id: c.event.id }, data: { campEnds: ago(48), jamStarts: ago(47), jamEnds: ago(10), resultsAt: ago(1) } })
  return { ...c, event, t }
}
const of = (eventId: string) => db.certificate.findMany({ where: { eventId }, orderBy: { kind: 'asc' } })

describe('belge dağıtımı', () => {
  it('yalnızca koşulu sağlayana verilir, neden verilmediği görünür', async () => {
    const c = await finished()
    await runCertificates(c.event.id)
    const list = await of(c.event.id)
    expect(list.map((x) => [x.kind, x.userId])).toEqual([['PARTICIPANT', c.people[0]!.id], ['INSTRUCTOR', c.teacher.id]])
    expect(list[1]!.body).toContain('1 eğitimde toplam 2 sa')
    const board = (await getCertificateBoard(c.organizer, c.event.id))!
    expect(board.waiting.map((w) => [w.user.id, w.ok])).toEqual([[c.people[1]!.id, false]])
    expect(board.waiting[0]!.why).toMatch(/Devam oranı %0/)
  })
  it('yoklaması kapanmayan eğitim varken katılım belgesi verilmez', async () => {
    const c = await finished({ closed: false })
    await runCertificates(c.event.id)
    expect((await of(c.event.id)).map((x) => x.kind)).toEqual(['INSTRUCTOR'])
  })
  it('zamanlayıcı ve organizatör aynı anda çalışsa da belge ve e-posta bir tane olur', async () => {
    const c = await finished()
    await Promise.all([runCertificates(c.event.id), runCertificates(c.event.id), issueAll(c.organizer, c.event.id), issueAll(c.organizer, c.event.id)])
    expect(await of(c.event.id)).toHaveLength(2)
    expect(await db.notification.count({ where: { userId: c.people[0]!.id, eventId: c.event.id } })).toBe(1)
  })
  it('jam bitmeden ya da otomatik dağıtım kapalıyken belge çıkmaz', async () => {
    const c = await makeCamp(1)
    await expect(issueAll(c.organizer, c.event.id)).rejects.toThrow(/jam bittikten/)
    const f = await finished()
    await db.event.update({ where: { id: f.event.id }, data: { certificatesAuto: false } })
    await runCertificates(f.event.id)
    expect(await of(f.event.id)).toHaveLength(0)
  })
  it('arşivlerken eksik belgeler tamamlanır', async () => {
    const c = await finished()
    await setEventStatus(c.organizer, c.event.id, 'ARCHIVED')
    expect(await of(c.event.id)).toHaveLength(2)
  })
  it('ödül belgesi kazanan takımın her üyesine, sonuç açıklanınca verilir', async () => {
    const c = await finished()
    const team = await db.team.create({ data: { eventId: c.event.id, number: 1, name: 'Kökler', members: { create: c.people.map((p) => ({ userId: p.id, category: 'PROGRAMMER' as const })) } } })
    const game = await db.game.create({ data: { eventId: c.event.id, teamId: team.id, slug: crypto.randomUUID(), title: 'Son Işık', description: 'd', genre: 'g', engine: 'e', technologies: [], instructions: 'i' } })
    await db.award.create({ data: { eventId: c.event.id, name: 'Birincilik', kind: 'RANK', place: 1, position: 0, winners: { create: { gameId: game.id } } } })
    await runCertificates(c.event.id)
    expect((await of(c.event.id)).filter((x) => x.kind === 'AWARD')).toHaveLength(0)
    await db.event.update({ where: { id: c.event.id }, data: { resultsFinalizedAt: ago(2) } })
    await runCertificates(c.event.id)
    const awards = (await of(c.event.id)).filter((x) => x.kind === 'AWARD')
    expect(awards).toHaveLength(2)
    expect(awards[0]!.body).toContain('Kökler takımıyla geliştirdiği “Son Işık”')
  })
  it('koşulu sağlamayana yalnızca gerekçeyle verilir', async () => {
    const c = await finished()
    const input = { eventId: c.event.id, userId: c.people[1]!.id, kind: 'PARTICIPANT' as const, awardId: '', reason: '' }
    await expect(grant(c.organizer, input)).rejects.toThrow(/Koşul sağlanmıyor/)
    expect(await winners(Array.from({ length: 4 }, () => grant(c.organizer, { ...input, reason: 'Sağlık raporu getirdi.' })))).toBe(1)
    await expect(grant(c.organizer, { ...input, userId: c.organizer.id })).rejects.toThrow(/uygun değil/)
  })
})

describe('belge güvenliği', () => {
  it('verilen belge değişmez, silinmez; iptal geri alınmaz ve otomatik yenilenmez', async () => {
    const c = await finished()
    await runCertificates(c.event.id)
    const [cert] = await of(c.event.id)
    const id = cert!.id
    await expect(db.certificate.update({ where: { id }, data: { personName: 'Başkası' } })).rejects.toThrow(/değiştirilemez/)
    await expect(db.certificate.delete({ where: { id } })).rejects.toThrow(/değiştirilemez/)
    await expect(db.certificate.update({ where: { id }, data: { personName: 'X', revokedAt: new Date(), revokedById: c.organizer.id, revokeReason: 'hile' } })).rejects.toThrow(/değiştirilemez/)
    expect(await winners([1, 2, 3].map(() => revoke(c.organizer, { certificateId: id, reason: 'Ad yanlış yazılmış.' })))).toBe(1)
    await expect(db.certificate.update({ where: { id }, data: { revokedAt: null, revokedById: null, revokeReason: null } })).rejects.toThrow(/değiştirilemez/)
    await runCertificates(c.event.id)
    expect(await of(c.event.id)).toHaveLength(2)
    await grant(c.organizer, { eventId: c.event.id, userId: c.people[0]!.id, kind: 'PARTICIPANT', awardId: '', reason: '' })
    const all = (await of(c.event.id)).filter((x) => x.kind === 'PARTICIPANT')
    expect(all.map((x) => !!x.revokedAt).sort()).toEqual([false, true])
    expect(new Set(all.map((x) => x.number)).size).toBe(2)
  })
  it('PDF’i yalnızca sahibi ve organizatör indirir; doğrulama kişisel bilgi vermez', async () => {
    const c = await finished()
    await runCertificates(c.event.id)
    const [cert] = await of(c.event.id)
    const other = await makeCamp(1)
    for (const stranger of [c.people[1]!, c.teacher, other.organizer, await makeUser()]) await expect(getCertificateFile(stranger, cert!.id)).rejects.toThrow(/bulunamadı/)
    await expect(getCertificateSample(c.teacher, c.event.id, 'JUDGE')).rejects.toThrow(/bulunamadı/)
    await expect(revoke(other.organizer, { certificateId: cert!.id, reason: 'deneme' })).rejects.toThrow(/bulunamadı/)
    const pdf = await renderCertificate(await getCertificateFile(c.people[0]!, cert!.id))
    expect(new TextDecoder().decode(pdf.slice(0, 5))).toBe('%PDF-')
    const open = (await verifyCertificate(cert!.number))!
    expect(Object.keys(open).sort()).toEqual(['event', 'eventName', 'issuedAt', 'kind', 'number', 'personName', 'revokedAt', 'title'])
  })
  it('şablon değişikliği verilmiş belgeyi etkilemez, yeni etkinliğe kopyalanır', async () => {
    const c = await finished()
    await saveCertificateTemplate(c.organizer, { eventId: c.event.id, kind: 'INSTRUCTOR', ...DEFAULTS.INSTRUCTOR, title: 'Teşekkür Belgesi' })
    await runCertificates(c.event.id)
    await saveCertificateTemplate(c.organizer, { eventId: c.event.id, kind: 'INSTRUCTOR', ...DEFAULTS.INSTRUCTOR, title: 'Başka' })
    expect((await of(c.event.id)).find((x) => x.kind === 'INSTRUCTOR')!.title).toBe('Teşekkür Belgesi')
    const copy = await createEvent(c.organizer, { name: 'Kopya', year: 2027, sourceId: c.event.id })
    expect((await db.certificateTemplate.findMany({ where: { eventId: copy } })).map((t) => t.title)).toEqual(['Başka'])
  })
  it('numara elle yazılınca da bulunur, bilinmeyen alan reddedilir', () => {
    expect(cleanNumber(' gj26 abcde 1234o ')).toBe('GJ26-ABCDE-12340')
    expect(cleanNumber('GJ26-ABCDE')).toBeNull()
    const base = { eventId: crypto.randomUUID(), kind: 'JUDGE', title: 'Jüri', enabled: '1' }
    expect(templateSchema.safeParse({ ...base, body: '{etkinlik} {oyun_sayisi}' }).success).toBe(true)
    expect(templateSchema.safeParse({ ...base, body: '{telefon}' }).success).toBe(false)
    expect(templateSchema.safeParse({ ...base, kind: 'PARTICIPANT', body: '{oyun}' }).success).toBe(false)
  })
})
