import sharp from 'sharp'
import { describe, expect, it } from 'vitest'
import { createEvent, getManagedEvent, readEventImage, setEventStatus, setImage, slugify, updateFields, updateGeneral, updateSelectionSettings, updateTheme } from '@/modules/event/admin'
import { fieldsSchema, generalSchema, selectionSettingsSchema } from '@/modules/event/schema'
import { getPublicEvent, listPublicEvents } from '@/modules/event/service'
import { db } from '@/server/db'
import { makeEvent, makeUser, makeSelection } from './helpers'

const organizerOf = (eventId: string) => makeUser([{ role: 'ORGANIZER', eventId }])
const reload = async (id: string) => db.user.findUniqueOrThrow({ where: { id }, include: { roles: true } })
const local = (d: Date) => new Date(d.getTime() + 3 * 3_600_000).toISOString().slice(0, 16)

async function generalInput(id: string, extra: Record<string, string> = {}) {
  const e = await db.event.findUniqueOrThrow({ where: { id } })
  const dates = Object.fromEntries((['applicationOpens', 'applicationCloses', 'campStarts', 'campEnds', 'jamStarts', 'jamEnds', 'resultsAt'] as const).map((k) => [k, local(e[k])]))
  return {
    eventId: id, name: e.name, year: String(e.year), slug: e.slug, summary: 'Özet', description: 'Açıklama', location: 'Balıkesir', contactEmail: 'a@test.example',
    rules: 'Bir\n\nİki', listed: '1', programmerQuota: '16', designerQuota: '8', correctionLimit: '1', transcriptKeepMonths: '12', personalKeepMonths: '36', ...dates, ...extra,
  }
}

describe('etkinlik oluşturma', () => {
  it('kopya bağımsızdır: yeni temayı ve formu değiştirmek eskisini değiştirmez', async () => {
    const old = await makeEvent()
    await db.event.update({ where: { id: old.id }, data: { theme: { accent: '#112233', accentDark: '#445566' } } })
    const organizer = await organizerOf(old.id)
    const id = await createEvent(organizer, { name: 'Yeni Jam', year: 2027, sourceId: old.id })
    const me = await reload(organizer.id)
    const copy = (await getManagedEvent(me.roles, id))!
    expect(copy).toMatchObject({ status: 'DRAFT', slug: expect.stringMatching(/^yeni-jam-2027(-\d+)?$/), programmerQuota: 16 })
    expect(copy.applicationOpens.getUTCFullYear() - old.applicationOpens.getUTCFullYear()).toBe(1)
    await updateTheme(me, { eventId: id, accent: '#ff0000', accentDark: '#ff8888', hero: 'gece', font: 'baloo', sections: ['takvim'] })
    await updateFields(me, id, [])
    expect((await db.event.findUniqueOrThrow({ where: { id: old.id } })).theme).toMatchObject({ accent: '#112233' })
    expect(await db.formField.count({ where: { eventId: old.id, active: true } })).toBe(1)
  })
  it('yetkisiz kişi oluşturamaz, kopyalayamaz, göremez', async () => {
    const [a, b] = await Promise.all([makeEvent(), makeEvent()])
    const organizer = await organizerOf(a.id)
    await expect(createEvent(await makeUser(), { name: 'X', year: 2027, sourceId: '' })).rejects.toThrow('yetkin')
    await expect(createEvent(organizer, { name: 'X', year: 2027, sourceId: b.id })).rejects.toThrow('bulunamadı')
    expect(await getManagedEvent(organizer.roles, b.id)).toBeNull()
    await expect(setEventStatus(organizer, b.id, 'DRAFT')).rejects.toThrow('bulunamadı')
  })
  it('Türkçe addan temiz adres üretir', () => expect(slugify('Çığır Açan Işık & Şölen!')).toBe('cigir-acan-isik-solen'))
})

describe('etkinlik ayarları', () => {
  it('tarih sırası bozuksa hangi alanın yanlış olduğunu söyler', async () => {
    const e = await makeEvent()
    const input = await generalInput(e.id, { campEnds: local(new Date(0)) })
    expect(generalSchema.safeParse(input).error?.issues[0]?.path).toEqual(['campEnds'])
    const ok = generalSchema.parse(await generalInput(e.id))
    expect(ok.rules).toEqual(['Bir', 'İki'])
    expect(local(ok.campStarts)).toBe(local(e.campStarts))
  })
  it('kontenjan, davetli sayısının altına indirilemez', async () => {
    const s = await makeSelection(1)
    await db.invitation.create({ data: { applicationId: s.people[0]!.id, eventId: s.event.id, category: 'PROGRAMMER', expiresAt: new Date(Date.now() + 1e6) } })
    await expect(updateGeneral(s.organizer, generalSchema.parse(await generalInput(s.event.id, { programmerQuota: '0' })))).rejects.toMatchObject({ fields: { programmerQuota: expect.any(String) } })
  })
  it('toplamı 100 olmayan ağırlıklar reddedilir, puanlanan ölçüt silinemez', async () => {
    const s = await makeSelection(1)
    const form = (liste: object[]) => ({ eventId: s.event.id, priorityClasses: '2,3', classBonus: '5', rejectedBonus: '5', reserveQuota: '8', confirmHours: '72', liste: JSON.stringify(liste) })
    for (const w of [[60, 30], [100, 1], [0, 100]]) expect(selectionSettingsSchema.safeParse(form(w.map((weight) => ({ label: 'A', weight })))).success).toBe(false)
    const review = await db.review.create({ data: { applicationId: s.people[0]!.id, reviewerId: s.organizer.id, scores: { create: { criterionId: s.criterion.id, value: 5 } } } })
    expect(review.id).toBeTruthy()
    await expect(updateSelectionSettings(s.organizer, selectionSettingsSchema.parse(form([{ label: 'Yeni', weight: 100 }])))).rejects.toThrow('silinemez')
  })
  it('yanıtlanmış alan silinmez, gizlenir', async () => {
    const e = await makeEvent()
    const [user, organizer] = await Promise.all([makeUser(), organizerOf(e.id)])
    const field = await db.formField.findFirstOrThrow({ where: { eventId: e.id } })
    await db.application.create({ data: { eventId: e.id, userId: user.id, answers: { create: { fieldId: field.id, value: 'https://a.example' } } } })
    const { liste } = fieldsSchema.parse({ eventId: e.id, liste: JSON.stringify([{ label: 'Bildiğin Araçlar', type: 'SELECT', options: 'Unity\nGodot\nUnity', required: true }]) })
    await updateFields(organizer, e.id, liste)
    const fields = await db.formField.findMany({ where: { eventId: e.id }, orderBy: { active: 'asc' } })
    expect(fields).toMatchObject([{ id: field.id, active: false }, { key: 'bildigin_araclar', options: ['Unity', 'Godot'], active: true }])
    expect(fieldsSchema.safeParse({ eventId: e.id, liste: JSON.stringify([{ label: 'A', type: 'SELECT', options: 'tek' }]) }).success).toBe(false)
  })
  it('taslak ve gizli etkinlik listede yoktur, arşiv değiştirilemez', async () => {
    const e = await makeEvent()
    const organizer = await organizerOf(e.id)
    await setEventStatus(organizer, e.id, 'DRAFT')
    expect(await getPublicEvent(e.slug)).toBeNull()
    await db.event.update({ where: { id: e.id }, data: { listed: false } })
    await setEventStatus(organizer, e.id, 'PUBLISHED')
    expect((await listPublicEvents()).some((x) => x.id === e.id)).toBe(false)
    await expect(setEventStatus(organizer, e.id, 'ARCHIVED')).rejects.toThrow('Sonuç tarihi')
    await db.event.update({ where: { id: e.id }, data: { status: 'ARCHIVED' } })
    await expect(updateFields(organizer, e.id, [])).rejects.toThrow('Arşivlenen')
  })
})

describe('etkinlik görseli', () => {
  it('yeniden kodlanır; taslaktayken yabancıya kapalıdır', async () => {
    const e = await makeEvent()
    await db.event.update({ where: { id: e.id }, data: { status: 'DRAFT' } })
    const organizer = await organizerOf(e.id)
    const png = await sharp({ create: { width: 900, height: 300, channels: 3, background: '#f00' } }).png().toBuffer()
    const id = await setImage(organizer, e.id, 'logo', 'logo.png', new Uint8Array(png))
    await expect(readEventImage(id, async () => [])).rejects.toThrow('bulunamadı')
    const file = await readEventImage(id, async () => organizer.roles)
    expect(await sharp(file.data).metadata()).toMatchObject({ format: 'webp', width: 512 })
  })
  it('SVG ve sahte görsel reddedilir', async () => {
    const e = await makeEvent()
    const organizer = await organizerOf(e.id)
    for (const body of ['<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"><script>alert(1)</script></svg>', '\x89PNG sahte']) {
      await expect(setImage(organizer, e.id, 'cover', 'a.png', new TextEncoder().encode(body))).rejects.toThrow('geçerli bir görsel')
    }
  })
})
