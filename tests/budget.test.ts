import { describe, expect, it } from 'vitest'
import { getBudget, saveCategories, saveEntry, deleteEntry } from '@/modules/finance/budget'
import { sponsorSchema, supportSchema } from '@/modules/finance/schema'
import { addSupport, deleteSponsor, deleteSupport, receiveSupport, saveSponsor, saveTiers } from '@/modules/finance/sponsors'
import { getEventPreview } from '@/modules/event/service'
import { allocate, getResources, getTeamResources, placeTeam, returnAllocation, saveEquipment, saveMeal, saveWorkspaces } from '@/modules/logistics/resources'
import { getTasks, listMyTasks, saveTask, setTaskStatus } from '@/modules/logistics/tasks'
import { db } from '@/server/db'
import { jamming, makeCamp, makeTraining, makeUser, winners } from './helpers'

describe('bütçe', () => {
  it('eğitmen ücreti, sponsor parası ve yemek kendi kaydından hesaplanır', async () => {
    const c = await makeCamp(2)
    const eventId = c.event.id
    const first = await makeTraining(eventId, c.teacher.id, { from: -500, to: -380 })
    await makeTraining(eventId, c.teacher.id, { from: 100, to: 160 })
    await db.payRate.create({ data: { eventId, role: 'INSTRUCTOR', hourlyKurus: 20_000 } })
    await db.earning.create({ data: { staffId: first.staff[0]!.id, actualMinutes: 90, status: 'APPROVED', approvedMinutes: 90, hourlyKurus: 20_000, amountKurus: 30_000, approvedById: c.organizer.id, approvedAt: new Date() } })
    await saveTiers(c.organizer, { eventId, liste: [{ name: 'Altın' }] })
    const tier = await db.sponsorTier.findFirstOrThrow({ where: { eventId } })
    const sponsorId = await saveSponsor(c.organizer, { eventId, sponsorId: '', name: 'Fidan AŞ', tierId: tier.id, url: '', visible: true })
    await addSupport(c.organizer, { sponsorId, kind: 'CASH', description: 'İlk taksit', amount: 100_000, received: true })
    await addSupport(c.organizer, { sponsorId, kind: 'CASH', description: 'İkinci taksit', amount: 50_000, received: false })
    await addSupport(c.organizer, { sponsorId, kind: 'IN_KIND', description: 'Tişört', amount: 40_000, received: true })
    await saveMeal(c.organizer, { eventId, mealId: '', name: 'Öğle', menu: '', location: 'Salon', servesAt: new Date(), servings: 10, unit: 1_500, paid: 14_000 })
    await saveCategories(c.organizer, { eventId, liste: [{ kind: 'EXPENSE', name: 'Baskı', planned: 5_000 }] })
    const [category] = await db.budgetCategory.findMany({ where: { eventId } })
    const entry = { eventId, entryId: '', categoryId: category!.id, description: 'Afiş', amount: 6_500, date: new Date() }
    await saveEntry(c.organizer, entry)

    const b = (await getBudget(c.organizer, eventId))!
    const line = (name: string) => { const l = b.lines.find((x) => x.name.startsWith(name))!; return [l.planned, l.actual] }
    expect(line('Sponsor')).toEqual([150_000, 100_000])
    // Onaylı 300 TL + yaklaşan eğitimin tahmini 200 TL.
    expect(line('Eğitmen')).toEqual([50_000, 30_000])
    expect(line('Yemek')).toEqual([15_000, 14_000])
    expect(line('Baskı')).toEqual([5_000, 6_500])
    expect(b.net.actual).toBe(100_000 - 50_500)
    expect(b.perPerson).toBe(25_250)
    expect(b.inKind).toBe(40_000)

    await expect(saveCategories(c.organizer, { eventId, liste: [] })).rejects.toThrow(/kayıt var/)
    await expect(saveCategories(c.organizer, { eventId, liste: [{ id: category!.id, kind: 'INCOME', name: 'Baskı', planned: 0 }] })).rejects.toThrow(/kayıt var/)
    await deleteEntry(c.organizer, (await db.budgetEntry.findFirstOrThrow({ where: { eventId } })).id)
    expect(await db.auditLog.count({ where: { eventId, action: 'butce.silindi' } })).toBe(1)
  })
  it('bütçeyi yalnızca o etkinliğin organizatörü görür ve değiştirir', async () => {
    const [a, b] = [await makeCamp(1), await makeCamp(1)]
    for (const who of [b.organizer, a.teacher, a.people[0]!]) {
      expect(await getBudget(who, a.event.id)).toBeNull()
      expect(await getResources(who, a.event.id)).toBeNull()
      expect(await getTasks(who, a.event.id)).toBeNull()
      await expect(saveCategories(who, { eventId: a.event.id, liste: [] })).rejects.toThrow(/bulunamadı/)
    }
    // Başka etkinliğin kategorisine kayıt yazılamaz.
    await saveCategories(b.organizer, { eventId: b.event.id, liste: [{ kind: 'EXPENSE', name: 'X', planned: 0 }] })
    const foreign = await db.budgetCategory.findFirstOrThrow({ where: { eventId: b.event.id } })
    await expect(saveEntry(a.organizer, { eventId: a.event.id, entryId: '', categoryId: foreign.id, description: 'x', amount: 1, date: new Date() })).rejects.toThrow(/düzelt/)
  })
  it('teslim alınan destek ve sponsoru silinemez; gizli sponsor ve tutar sayfaya çıkmaz', async () => {
    const c = await makeCamp(1)
    const eventId = c.event.id
    await saveTiers(c.organizer, { eventId, liste: [{ name: 'A' }, { name: 'B' }] })
    const tiers = await db.sponsorTier.findMany({ where: { eventId }, orderBy: { position: 'asc' } })
    await saveTiers(c.organizer, { eventId, liste: [{ id: tiers[0]!.id, name: 'B' }, { id: tiers[1]!.id, name: 'A' }] })
    const make = (name: string, visible: boolean) => saveSponsor(c.organizer, { eventId, sponsorId: '', name, tierId: tiers[0]!.id, url: '', visible })
    const id = await make('Açık', true)
    await make('Gizli', false)
    await expect(make('Açık', true)).rejects.toThrow(/düzelt/)
    await addSupport(c.organizer, { sponsorId: id, kind: 'CASH', description: 'x', amount: 100, received: true })
    const support = await db.sponsorSupport.findFirstOrThrow({ where: { sponsorId: id } })
    await expect(deleteSponsor(c.organizer, id)).rejects.toThrow(/silinemez/)
    await expect(deleteSupport(c.organizer, support.id)).rejects.toThrow(/silinemez/)
    const page = JSON.stringify((await getEventPreview(eventId))!.sponsorTiers)
    expect(page).toContain('Açık')
    expect(page).not.toMatch(/Gizli|amountKurus|supports/)
    await receiveSupport(c.organizer, { supportId: support.id, on: false })
    await deleteSponsor(c.organizer, id)
  })
  it('sponsor adresinde yalnızca http(s) kabul edilir, nakdî destek tutarsız olamaz', () => {
    const base = { eventId: crypto.randomUUID(), name: 'X', tierId: crypto.randomUUID() }
    expect(sponsorSchema.safeParse({ ...base, url: 'https://ornek.com' }).success).toBe(true)
    for (const url of ['javascript:alert(1)', 'data:text/html,x', 'ornek']) expect(sponsorSchema.safeParse({ ...base, url }).success).toBe(false)
    const s = { sponsorId: crypto.randomUUID(), description: 'x' }
    expect(supportSchema.safeParse({ ...s, kind: 'CASH', amount: '' }).success).toBe(false)
    expect(supportSchema.safeParse({ ...s, kind: 'IN_KIND', amount: '' }).success).toBe(true)
  })
})

describe('alan, ekipman ve görevler', () => {
  it('alan kapasitesi aşılmaz, doluyken küçültülemez', async () => {
    const j = await jamming()
    const eventId = j.event.id
    await saveWorkspaces(j.organizer, { eventId, liste: [{ name: 'Lab', capacity: 3, note: '' }] })
    const [lab] = await db.workspace.findMany({ where: { eventId } })
    expect(await winners([j.a, j.b].map((t) => placeTeam(j.organizer, { eventId, teamId: t.id, workspaceId: lab!.id })))).toBe(1)
    await expect(saveWorkspaces(j.organizer, { eventId, liste: [{ id: lab!.id, name: 'Lab', capacity: 1, note: '' }] })).rejects.toThrow(/kapasite/)
    await expect(saveWorkspaces(j.organizer, { eventId, liste: [] })).rejects.toThrow(/kullanımda/)
  })
  it('aynı anda verilen ekipman eldekini aşmaz; veritabanı da engeller', async () => {
    const j = await jamming()
    const eventId = j.event.id
    await saveEquipment(j.organizer, { eventId, liste: [{ name: 'Tablet', detail: '', quantity: 3 }] })
    const [tablet] = await db.equipment.findMany({ where: { eventId } })
    const give = (team: { id: string }) => allocate(j.organizer, { equipmentId: tablet!.id, target: `takim:${team.id}`, quantity: 2 })
    expect(await winners([give(j.a), give(j.b), give(j.a), give(j.b)])).toBe(1)
    await expect(db.equipmentAllocation.create({ data: { eventId, equipmentId: tablet!.id, teamId: j.a.id, quantity: 2 } })).rejects.toThrow(/eldeki adedi/)
    await expect(db.equipment.update({ where: { id: tablet!.id }, data: { quantity: 1 } })).rejects.toThrow(/eldeki adedi/)
    const given = await db.equipmentAllocation.findFirstOrThrow({ where: { eventId } })
    expect((await getTeamResources(given.teamId!)).equipment.map((e) => [e.name, e.quantity])).toEqual([['Tablet', 2]])
    expect(await winners([1, 2].map(() => returnAllocation(j.organizer, given.id)))).toBe(1)
    await allocate(j.organizer, { equipmentId: tablet!.id, target: `takim:${j.b.id}`, quantity: 3 })
    // Başka etkinliğin takımına verilemez.
    const other = await jamming()
    await returnAllocation(j.organizer, (await db.equipmentAllocation.findFirstOrThrow({ where: { eventId, returnedAt: null } })).id)
    await expect(allocate(j.organizer, { equipmentId: tablet!.id, target: `takim:${other.a.id}`, quantity: 1 })).rejects.toThrow(/Takım bulunamadı/)
  })
  it('görev yalnızca etkinliğin organizatörüne verilir ve bir kez bildirilir', async () => {
    const c = await makeCamp(1)
    const eventId = c.event.id
    const second = await makeUser([{ role: 'ORGANIZER', eventId }])
    const input = { eventId, taskId: '', title: 'Salonu ayarla', detail: '', dueAt: '' as const }
    await expect(saveTask(c.organizer, { ...input, assigneeId: c.teacher.id })).rejects.toThrow(/düzelt/)
    await saveTask(c.organizer, { ...input, assigneeId: second.id })
    const [t] = await listMyTasks(second.id)
    await saveTask(c.organizer, { ...input, taskId: t!.id, title: 'Salonu ve sesi ayarla', assigneeId: second.id })
    expect(await db.notification.count({ where: { userId: second.id } })).toBe(1)
    await setTaskStatus(second, { taskId: t!.id, status: 'DONE' })
    expect(await listMyTasks(second.id)).toHaveLength(0)
    await expect(setTaskStatus(c.people[0]!, { taskId: t!.id, status: 'TODO' })).rejects.toThrow(/bulunamadı/)
  })
})
