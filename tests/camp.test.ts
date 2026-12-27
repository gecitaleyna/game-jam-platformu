import { describe, expect, it } from 'vitest'
import { readFileFor } from '@/modules/application/service'
import { amountOf, approveEarning, correctEarning, getPayBoard, listOwnEarnings, markPaid, reportMinutes, resolveRate, saveRates, undoPayment } from '@/modules/camp/pay'
import { materialSchema, ratesSchema, trainingSchema } from '@/modules/camp/schema'
import { addMember, removeMember } from '@/modules/camp/team'
import { answerQuestion, askQuestion, getTraining, rateTraining, removeMaterial, saveTraining, setTrainingStatus, uploadMaterial } from '@/modules/camp/training'
import { db } from '@/server/db'
import { makeCamp, makeTraining, makeUser, PDF, winners } from './helpers'

type Camp = Awaited<ReturnType<typeof makeCamp>>
const HOUR = 3_600_000
const NOW = Date.now()
const input = (c: Camp, o: Partial<Parameters<typeof saveTraining>[1]> = {}) => ({
  eventId: c.event.id, trainingId: '', title: 'Godot', description: '-', location: 'Lab 1', startsAt: new Date(NOW + 24 * HOUR), endsAt: new Date(NOW + 26 * HOUR),
  mandatory: true, bildir: false, liste: [{ kisi: `INSTRUCTOR:${c.teacher.id}`, ucret: null }], ...o,
})
const reason = 'Ders yarım saat uzadı.'

describe('eğitim programı', () => {
  it('salon ve eğitmen çakışmasını eşzamanlı kayıtta da engeller', async () => {
    const c = await makeCamp()
    expect(await winners(Array.from({ length: 4 }, () => saveTraining(c.organizer, input(c))))).toBe(1)
    await expect(saveTraining(c.organizer, input(c, { liste: [] }))).rejects.toMatchObject({ fields: { location: expect.stringContaining('Godot') } })
    await expect(saveTraining(c.organizer, input(c, { location: 'Lab 2' }))).rejects.toMatchObject({ fields: { 'liste.0.kisi': expect.stringContaining('Godot') } })
    // Biri biterken diğeri başlayabilir.
    await saveTraining(c.organizer, input(c, { startsAt: new Date(input(c).endsAt.getTime() + 1000), endsAt: new Date(Date.now() + 28 * HOUR) }))
  })
  it('kamp dışındaki saati, ekipte olmayanı ve yetkisiz kişiyi reddeder', async () => {
    const c = await makeCamp()
    await expect(saveTraining(c.organizer, input(c, { endsAt: new Date(Date.now() + 200 * HOUR) }))).rejects.toMatchObject({ fields: { startsAt: expect.any(String) } })
    await expect(saveTraining(c.organizer, input(c, { liste: [{ kisi: `ASSISTANT:${c.teacher.id}`, ucret: null }] }))).rejects.toMatchObject({ fields: { 'liste.0.kisi': expect.stringContaining('ekibinde değil') } })
    for (const actor of [c.teacher, c.people[0]!, (await makeCamp()).organizer]) await expect(saveTraining(actor, input(c))).rejects.toThrow('bulunamadı')
  })
  it('yer değişikliğini ve iptali katılımcılara bildirir', async () => {
    const c = await makeCamp(2)
    const id = await saveTraining(c.organizer, input(c))
    const mails = () => db.emailOutbox.findMany({ where: { dedupeKey: { startsWith: `program:${id}` } } })
    expect(await mails()).toHaveLength(0)
    await saveTraining(c.organizer, input(c, { trainingId: id, bildir: true }))
    expect(await mails()).toHaveLength(0)
    await saveTraining(c.organizer, input(c, { trainingId: id, bildir: true, location: 'Amfi 3' }))
    expect(await mails()).toHaveLength(3)
    await setTrainingStatus(c.organizer, id, 'CANCELLED')
    expect((await mails()).filter((m) => m.subject.startsWith('Eğitim iptal'))).toHaveLength(3)
    // İptal edilenin yeri boşalır; dolduysa eğitim geri alınamaz.
    await saveTraining(c.organizer, input(c, { location: 'Amfi 3', title: 'Blender' }))
    await expect(setTrainingStatus(c.organizer, id, 'PLANNED')).rejects.toThrow('Blender')
  })
  it('bitişi başlangıçtan önce olan ve kişisi yinelenen formu kabul etmez', () => {
    const kisi = 'INSTRUCTOR:01a2b275-a6f4-776e-860e-5a9ce65c3b15'
    const result = trainingSchema.safeParse({ eventId: kisi.slice(11), title: 'x', description: 'x', location: 'x', startsAt: '2027-01-02T10:00', endsAt: '2027-01-02T09:00', liste: JSON.stringify([{ kisi, ucret: '' }, { kisi, ucret: '250,50' }]) })
    expect(result.error!.issues.map((i) => i.path.join('.'))).toEqual(['endsAt', 'liste.1.kisi'])
  })
})

describe('materyal, soru ve değerlendirme', () => {
  it('kılık değiştirmiş, izinsiz ve betikli dosyayı reddeder', async () => {
    const c = await makeCamp(1)
    const t = await makeTraining(c.event.id, c.teacher.id)
    const bytes = (s: string) => new TextEncoder().encode(s)
    for (const [name, data] of [['ders.pdf', bytes('<script>')], ['ders.exe', bytes('MZ')], ['ders.html', bytes('<html>')], ['constructor', PDF], ['ders.zip', PDF], ['ders.pdf', bytes('%PDF-1.4 /OpenAction<</S/JavaScript>> %%EOF')]] as const) {
      await expect(uploadMaterial(c.teacher, t.id, '', name, data)).rejects.toMatchObject({ code: 'INVALID' })
    }
    expect(await db.trainingMaterial.count({ where: { trainingId: t.id } })).toBe(0)
  })
  it('dosyayı yalnızca etkinliktekiler açar, kaldırılınca kimse açamaz', async () => {
    const c = await makeCamp(1)
    const t = await makeTraining(c.event.id, c.teacher.id)
    await uploadMaterial(c.teacher, t.id, 'Slaytlar', 'ders.pdf', PDF)
    await expect(uploadMaterial(c.people[0]!, t.id, '', 'ders.pdf', PDF)).rejects.toThrow('bulunamadı')
    const m = await db.trainingMaterial.findFirstOrThrow({ where: { trainingId: t.id } })
    expect((await readFileFor(c.people[0]!, m.fileId!)).name).toBe('ders.pdf')
    await expect(readFileFor((await makeCamp(1)).people[0]!, m.fileId!)).rejects.toThrow('bulunamadı')
    await removeMaterial(c.teacher, m.id)
    await expect(readFileFor(c.teacher, m.fileId!)).rejects.toThrow('bulunamadı')
  })
  it('javascript: adresini bağlantı olarak kabul etmez', () => {
    const base = { trainingId: '01a2b275-a6f4-776e-860e-5a9ce65c3b15', kind: 'LINK', title: 'x' }
    expect(materialSchema.safeParse({ ...base, content: 'javascript:alert(1)' }).success).toBe(false)
    expect(materialSchema.safeParse({ ...base, content: 'https://github.com/godotengine/godot' }).success).toBe(true)
  })
  it('soruyu eğitmen yanıtlar; yalnızca katılan değerlendirir ve adı gizli kalır', async () => {
    const c = await makeCamp(2)
    const t = await makeTraining(c.event.id, c.teacher.id, { from: -120, to: -10 })
    const [p, q] = c.people
    await askQuestion(p!, { trainingId: t.id, body: 'Kaynaklar nerede?' })
    const question = await db.trainingQuestion.findFirstOrThrow({ where: { trainingId: t.id } })
    await expect(answerQuestion(q!, { questionId: question.id, body: 'x' })).rejects.toThrow('bulunamadı')
    await answerQuestion(c.teacher, { questionId: question.id, body: 'Materyallerde.' })
    await expect(rateTraining(p!, { trainingId: t.id, score: 5, comment: '' })).rejects.toThrow('katıldığın')
    await db.attendance.create({ data: { trainingId: t.id, userId: p!.id, status: 'PRESENT', method: 'QR' } })
    await rateTraining(p!, { trainingId: t.id, score: 4, comment: 'Güzeldi' })
    const view = (await getTraining(c.teacher, c.event.id, t.id))!
    expect(view.rating).toEqual({ average: 4, count: 1, comments: ['Güzeldi'] })
    expect((await getTraining(q!, c.event.id, t.id))!.rating).toBeNull()
    expect(await getTraining(await makeUser(), c.event.id, t.id)).toBeNull()
  })
})

describe('hakediş', () => {
  async function finished(o: { rate?: number } = {}) {
    const c = await makeCamp(0)
    const t = await makeTraining(c.event.id, c.teacher.id, { from: -200, to: -80 })
    const staffId = t.staff[0]!.id
    await saveRates(c.organizer, { eventId: c.event.id, INSTRUCTOR: o.rate ?? 60_000, ASSISTANT: 30_000, liste: [] })
    await reportMinutes(c.teacher, { staffId, minutes: 100 })
    const earningId = (await db.earning.findUniqueOrThrow({ where: { staffId } })).id
    return { ...c, t, staffId, earningId, earning: () => db.earning.findUniqueOrThrow({ where: { id: earningId } }) }
  }
  it('en özel tarifeyi seçer ve kuruşu yuvarlar', () => {
    const rates = [{ role: 'INSTRUCTOR' as const, userId: null, hourlyKurus: 100 }, { role: 'INSTRUCTOR' as const, userId: 'a', hourlyKurus: 200 }, { role: 'ASSISTANT' as const, userId: null, hourlyKurus: 50 }]
    const s = (role: 'INSTRUCTOR' | 'ASSISTANT', userId: string, hourlyKurus: number | null = null) => resolveRate({ role, userId, hourlyKurus }, rates)
    expect([s('INSTRUCTOR', 'a', 0), s('INSTRUCTOR', 'a'), s('INSTRUCTOR', 'b'), s('ASSISTANT', 'a')]).toEqual([0, 200, 100, 50])
    expect(resolveRate({ role: 'ASSISTANT', userId: 'a', hourlyKurus: null }, [])).toBeNull()
    expect(amountOf(100, 25_050)).toBe(41_750)
    const parsed = ratesSchema.parse({ eventId: '01a2b275-a6f4-776e-860e-5a9ce65c3b15', INSTRUCTOR: '1.250,50', ASSISTANT: '', liste: '[]' })
    expect([parsed.INSTRUCTOR, parsed.ASSISTANT]).toEqual([125_050, null])
  })
  it('onaylanan süreden hesaplar; tarife değişince onaylı tutar korunur', async () => {
    const f = await finished()
    await approveEarning(f.organizer, { earningId: f.earningId, minutes: 90 })
    await saveRates(f.organizer, { eventId: f.event.id, INSTRUCTOR: 999_900, ASSISTANT: null, liste: [] })
    expect(await f.earning()).toMatchObject({ status: 'APPROVED', actualMinutes: 100, approvedMinutes: 90, hourlyKurus: 60_000, amountKurus: 90_000 })
    await expect(reportMinutes(f.teacher, { staffId: f.staffId, minutes: 500 })).rejects.toThrow('değiştirilemez')
    expect(await getPayBoard(f.organizer, f.event.id)).toMatchObject({ total: 90_000, paid: 0, people: [{ minutes: 90, amount: 90_000 }] })
  })
  it('düzeltmeyi eski değerleriyle kaydeder; kayıtsız değişikliği veritabanı da reddeder', async () => {
    const f = await finished()
    await approveEarning(f.organizer, { earningId: f.earningId, minutes: 60 })
    await expect(db.earning.update({ where: { id: f.earningId }, data: { amountKurus: 1 } })).rejects.toThrow()
    await expect(db.earning.delete({ where: { id: f.earningId } })).rejects.toThrow()
    await correctEarning(f.organizer, { earningId: f.earningId, minutes: 90, hourly: 60_000, reason })
    const [row] = await db.earningCorrection.findMany({ where: { earningId: f.earningId } })
    expect(row).toMatchObject({ beforeMinutes: 60, beforeAmount: 60_000, afterMinutes: 90, afterAmount: 90_000, reason, actorId: f.organizer.id })
    // Eski düzeltme kaydı yeni bir değişikliği haklı çıkarmaz.
    await expect(db.earning.update({ where: { id: f.earningId }, data: { approvedMinutes: 60, amountKurus: 60_000 } })).rejects.toThrow()
    await expect(db.earningCorrection.update({ where: { id: row!.id }, data: { reason: 'başka bir gerekçe' } })).rejects.toThrow()
  })
  it('bir kez onaylanır ve ödenir; ödenen ancak ödeme geri alınınca düzeltilir', async () => {
    const f = await finished()
    const pay = () => markPaid(f.organizer, { earningId: f.earningId, paidAt: new Date(), note: 'Havale' })
    await expect(pay()).rejects.toThrow('Önce hakedişi onayla')
    expect(await winners(Array.from({ length: 4 }, () => approveEarning(f.organizer, { earningId: f.earningId, minutes: 60 })))).toBe(1)
    expect(await winners(Array.from({ length: 4 }, pay))).toBe(1)
    const fix = () => correctEarning(f.organizer, { earningId: f.earningId, minutes: 30, hourly: 60_000, reason })
    await expect(fix()).rejects.toThrow('geri al')
    await undoPayment(f.organizer, { earningId: f.earningId, reason })
    await fix()
    expect(await f.earning()).toMatchObject({ status: 'APPROVED', amountKurus: 30_000, paidAt: null })
  })
  it('kişi yalnızca kendi hakedişini görür ve kendi hakedişini onaylayamaz', async () => {
    const f = await finished()
    const other = await makeUser([{ role: 'INSTRUCTOR', eventId: f.event.id }])
    expect(await listOwnEarnings(other.id)).toEqual([])
    expect(await listOwnEarnings(f.teacher.id)).toMatchObject([{ rate: 60_000, planned: 120, earning: { actualMinutes: 100 } }])
    for (const actor of [f.teacher, other]) {
      expect(await getPayBoard(actor, f.event.id)).toBeNull()
      await expect(approveEarning(actor, { earningId: f.earningId, minutes: 60 })).rejects.toThrow('bulunamadı')
    }
    await expect(reportMinutes(other, { staffId: f.staffId, minutes: 1 })).rejects.toThrow('bulunamadı')
    const role = await db.roleAssignment.create({ data: { userId: f.teacher.id, role: 'ORGANIZER', eventId: f.event.id } })
    await expect(approveEarning({ ...f.teacher, roles: [...f.teacher.roles, role] }, { earningId: f.earningId, minutes: 60 })).rejects.toThrow('Kendi hakedişin')
  })
  it('ücreti belli olmayanı onaylamaz; süresi bildirilen eğitmen çıkarılamaz', async () => {
    const f = await finished()
    await saveRates(f.organizer, { eventId: f.event.id, INSTRUCTOR: null, ASSISTANT: null, liste: [] })
    await expect(approveEarning(f.organizer, { earningId: f.earningId, minutes: 60 })).rejects.toThrow('saatlik ücret yok')
    await expect(saveTraining(f.organizer, { ...input(f), trainingId: f.t.id, startsAt: f.t.startsAt, endsAt: f.t.endsAt, liste: [] })).rejects.toThrow('çıkarılamaz')
    await expect(setTrainingStatus(f.organizer, f.t.id, 'CANCELLED')).rejects.toThrow('iptal edilemez')
  })
})

describe('ekip', () => {
  it('hesabı olmayana etkinleştirme bağlantısı gönderir; programdaki kişiyi çıkarmaz', async () => {
    const c = await makeCamp(0)
    const email = `yeni-${c.event.id}@example.test`
    const add = () => addMember(c.organizer, { eventId: c.event.id, name: 'Yeni Eğitmen', email, role: 'INSTRUCTOR' })
    await add()
    await expect(add()).rejects.toThrow('zaten')
    expect((await db.emailOutbox.findMany({ where: { recipient: email } })).map((m) => m.body.includes('/etkinlestir?token='))).toEqual([true])
    await expect(addMember(c.teacher, { eventId: c.event.id, name: 'x', email, role: 'JUDGE' })).rejects.toThrow('bulunamadı')
    const user = await db.user.findUniqueOrThrow({ where: { email }, include: { roles: true } })
    const id = await saveTraining(c.organizer, input(c, { liste: [{ kisi: `INSTRUCTOR:${user.id}`, ucret: null }] }))
    await expect(removeMember(c.organizer, user.roles[0]!.id)).rejects.toThrow('Godot')
    await setTrainingStatus(c.organizer, id, 'CANCELLED')
    await removeMember(c.organizer, user.roles[0]!.id)
    expect(await db.roleAssignment.count({ where: { userId: user.id } })).toBe(0)
    // Organizatör rolü buradan kaldırılamaz.
    await expect(removeMember(c.organizer, c.organizer.roles[0]!.id)).rejects.toThrow('bulunamadı')
  })
})
