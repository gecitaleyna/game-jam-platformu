import { describe, expect, it } from 'vitest'
import { checkIn, closeAttendance, closeCode, currentCode, getAttendanceReport, getRoll, openCode, runAttendanceMaintenance, saveAttendance } from '@/modules/camp/attendance'
import { attendanceRate, meetsRule } from '@/modules/camp/rate'
import { db } from '@/server/db'
import { makeCamp, makeTraining, makeUser, winners } from './helpers'

const rules = { attendanceThreshold: 80, lateCredit: 50, excusedIgnored: true }
const scan = async (actor: Parameters<typeof currentCode>[0], trainingId: string) => {
  const code = await currentCode(actor, trainingId)
  if (!code.open) throw new Error('kapalı')
  const url = new URL(code.url)
  return { id: url.pathname.split('/').at(-1)!, token: url.searchParams.get('kod')! }
}
async function opened(participants = 2, o = {}, t = {}) {
  const c = await makeCamp(participants, o)
  const training = await makeTraining(c.event.id, c.teacher.id, t)
  await openCode(c.teacher, training.id, 10)
  return { ...c, training, code: await scan(c.teacher, training.id) }
}
const mark = (c: Awaited<ReturnType<typeof opened>>, i: number, status: 'PRESENT' | 'LATE' | 'EXCUSED' | 'ABSENT', reason = '') =>
  saveAttendance(c.teacher, { trainingId: c.training.id, entries: [[c.people[i]!.id, status]], reason })

describe('devam oranı', () => {
  it('geç katılımı, mazereti ve eşiği kurala göre hesaplar', () => {
    expect(attendanceRate([], rules)).toBeNull()
    expect(attendanceRate(['PRESENT', 'LATE', 'EXCUSED', 'ABSENT'], rules)).toBe(50)
    expect(attendanceRate(['PRESENT', 'LATE', 'EXCUSED', 'ABSENT'], { ...rules, excusedIgnored: false })).toBe(37.5)
    expect(attendanceRate(['EXCUSED'], rules)).toBeNull()
    expect([meetsRule(80, rules), meetsRule(79.9, rules), meetsRule(null, rules)]).toEqual([true, false, true])
  })
})

describe('QR yoklama', () => {
  it('geçerli kodu bir kez kabul eder; aynı anda gelen tekrarları reddeder', async () => {
    const c = await opened()
    expect(await winners(Array.from({ length: 6 }, () => checkIn(c.people[0]!, c.code.id, c.code.token)))).toBe(1)
    await expect(checkIn(c.people[0]!, c.code.id, c.code.token)).rejects.toThrow('daha önce')
    expect(await db.attendance.findMany({ where: { trainingId: c.training.id } })).toMatchObject([{ status: 'PRESENT', method: 'QR' }])
    expect(await db.attendanceChange.count({ where: { trainingId: c.training.id } })).toBe(1)
  })
  it('eskiyen, uydurma, süresi dolan ve kapatılan kodu reddeder', async () => {
    const c = await opened()
    const p = c.people[0]!
    await expect(checkIn(p, c.code.id, c.code.token, Date.now() + 61_000)).rejects.toThrow('süresi doldu')
    await expect(checkIn(p, c.code.id, 'x'.repeat(22))).rejects.toThrow('süresi doldu')
    await expect(checkIn(p, c.code.id, 'ş')).rejects.toThrow('süresi doldu')
    await db.attendanceCode.update({ where: { id: c.code.id }, data: { expiresAt: new Date(Date.now() - 1) } })
    await expect(checkIn(p, c.code.id, c.code.token)).rejects.toThrow('süresi doldu')
    await db.attendanceCode.update({ where: { id: c.code.id }, data: { expiresAt: new Date(Date.now() + 60_000) } })
    await closeCode(c.teacher, c.training.id)
    await expect(checkIn(p, c.code.id, c.code.token)).rejects.toThrow('süresi doldu')
    expect(await db.attendance.count({ where: { trainingId: c.training.id } })).toBe(0)
  })
  it('yalnızca katılımcının yoklamasını alır; ayrılan üyenin erişimi biter', async () => {
    const c = await opened()
    await expect(checkIn(await makeUser(), c.code.id, c.code.token)).rejects.toThrow('katılımcısı değilsin')
    const other = await makeCamp(1)
    await expect(checkIn(other.people[0]!, c.code.id, c.code.token)).rejects.toThrow('katılımcısı değilsin')
    await db.roleAssignment.deleteMany({ where: { userId: c.people[1]!.id } })
    expect((await getRoll(c.teacher, c.event.id, c.training.id))!.rows).toHaveLength(1)
  })
  it('belirlenen dakikadan sonra geleni geç yazar', async () => {
    const c = await opened(1, { lateAfterMinutes: 10 }, { from: -11 })
    expect(await checkIn(c.people[0]!, c.code.id, c.code.token)).toMatchObject({ status: 'LATE' })
  })
  it('kodu ve listeyi yalnızca o eğitimin eğitmeni ve organizatör görür', async () => {
    const c = await opened()
    const outsider = await makeUser([{ role: 'INSTRUCTOR', eventId: c.event.id }])
    for (const actor of [outsider, c.people[0]!]) {
      await expect(currentCode(actor, c.training.id)).rejects.toThrow('bulunamadı')
      await expect(openCode(actor, c.training.id, 5)).rejects.toThrow('bulunamadı')
      expect(await getRoll(actor, c.event.id, c.training.id)).toBeNull()
      await expect(saveAttendance(actor, { trainingId: c.training.id, entries: [], reason: '' })).rejects.toThrow('bulunamadı')
    }
    expect((await currentCode(c.organizer, c.training.id)).open).toBe(true)
    expect(JSON.stringify(await currentCode(c.organizer, c.training.id))).not.toContain((await db.attendanceCode.findFirstOrThrow({ where: { id: c.code.id } })).secret)
  })
})

describe('elle yoklama ve geçmiş', () => {
  it('kaydı değiştirmek gerekçe ister, eski değer değiştirilemez biçimde saklanır', async () => {
    const c = await opened()
    await mark(c, 0, 'ABSENT')
    await expect(mark(c, 0, 'EXCUSED')).rejects.toMatchObject({ fields: { reason: expect.any(String) } })
    await mark(c, 0, 'EXCUSED', 'Sağlık raporu getirdi')
    const changes = await db.attendanceChange.findMany({ where: { trainingId: c.training.id }, orderBy: { createdAt: 'asc' } })
    expect(changes).toMatchObject([{ before: null, after: 'ABSENT' }, { before: 'ABSENT', after: 'EXCUSED', reason: 'Sağlık raporu getirdi', actorId: c.teacher.id }])
    await expect(db.attendanceChange.update({ where: { id: changes[0]!.id }, data: { after: 'PRESENT' } })).rejects.toThrow()
    await expect(db.attendanceChange.delete({ where: { id: changes[0]!.id } })).rejects.toThrow()
  })
  it('başka etkinliğin kişisini kabul etmez, başlamamış eğitimde açılmaz', async () => {
    const c = await opened()
    await expect(saveAttendance(c.teacher, { trainingId: c.training.id, entries: [[(await makeUser()).id, 'PRESENT']], reason: '' })).rejects.toThrow('katılımcısı olmayan')
    const later = await makeTraining(c.event.id, c.teacher.id, { from: 200, to: 260 })
    await expect(openCode(c.teacher, later.id, 5)).rejects.toThrow('30 dakika')
  })
  it('kapanınca gelmeyenleri yazar, koşulun altındakini bir kez uyarır', async () => {
    const c = await opened(3)
    await mark(c, 0, 'PRESENT')
    await mark(c, 1, 'EXCUSED')
    expect(await closeAttendance(c.teacher, c.training.id)).toEqual({ absent: 1, warned: 1 })
    await expect(closeAttendance(c.teacher, c.training.id)).rejects.toThrow('zaten kapalı')
    expect(await db.emailOutbox.findMany({ where: { dedupeKey: { startsWith: `devam:${c.training.id}` } } })).toMatchObject([{ recipient: c.people[2]!.email }])
    await expect(checkIn(c.people[2]!, c.code.id, c.code.token)).rejects.toThrow('süresi doldu')

    const report = (await getAttendanceReport(c.organizer, c.event.id))!
    expect(report.rows.map((r) => [r.rate, r.ok]).sort()).toEqual([[0, false], [100, true], [null, true]].sort())
    const own = (await getAttendanceReport(c.people[2]!, c.event.id))!
    expect(own.rows).toHaveLength(1)
    expect(own.rows[0]).toMatchObject({ rate: 0, cells: ['ABSENT'] })
  })
  it('isteğe bağlı eğitim orana girmez; unutulan yoklamayı zamanlayıcı kapatır', async () => {
    const c = await makeCamp(2)
    const t = await makeTraining(c.event.id, c.teacher.id, { from: -900, to: -800, mandatory: false })
    await saveAttendance(c.teacher, { trainingId: t.id, entries: [[c.people[0]!.id, 'PRESENT']], reason: '' })
    await runAttendanceMaintenance()
    expect(await db.attendance.count({ where: { trainingId: t.id, status: 'ABSENT', method: 'SYSTEM' } })).toBe(1)
    expect((await getAttendanceReport(c.organizer, c.event.id))!.rows.every((r) => r.rate === null)).toBe(true)
  })
})
