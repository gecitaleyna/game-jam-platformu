import { randomUUID } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { facultySchema } from '@/modules/faculty/schema'
import { deleteFaculty, saveFaculty } from '@/modules/faculty/service'
import { db } from '@/server/db'
import { makeEvent, makeUser, winners } from './helpers'

const parse = (name: string, liste: unknown[], facultyId = '') => facultySchema.parse({ facultyId, name, liste: JSON.stringify(liste) })
const find = (name: string) => db.faculty.findUniqueOrThrow({ where: { name }, include: { departments: { orderBy: { name: 'asc' } } } })

describe('fakülte ve bölümler', () => {
  it('eklenir, adlar yer değiştirebilir, listeden çıkan bölüm silinir', async () => {
    const admin = await makeUser([{ role: 'SYSTEM_ADMIN', eventId: null }])
    const name = randomUUID()
    await saveFaculty(admin.id, parse(name, [{ name: 'A', active: true }, { name: 'B', active: true }, { name: 'C', active: true }]))
    const [a, b] = (await find(name)).departments
    await saveFaculty(admin.id, parse(name, [{ id: a!.id, name: 'B', active: true }, { id: b!.id, name: 'A', active: false }], (await find(name)).id))
    expect((await find(name)).departments.map((d) => [d.id, d.name, d.active])).toEqual([[b!.id, 'A', false], [a!.id, 'B', true]])
  })

  it('başvurusu olan bölüm silinmez ama gizlenir; fakültesi de silinmez', async () => {
    const admin = await makeUser([{ role: 'SYSTEM_ADMIN', eventId: null }])
    const name = randomUUID()
    await saveFaculty(admin.id, parse(name, [{ name: 'Dolu', active: true }]))
    const f = await find(name)
    const event = await makeEvent()
    await db.application.create({ data: { userId: (await makeUser()).id, eventId: event.id, departmentId: f.departments[0]!.id } })
    await expect(saveFaculty(admin.id, parse(name, [{ name: 'Yeni', active: true }], f.id))).rejects.toThrow('silinemez')
    await expect(deleteFaculty(admin.id, f.id)).rejects.toThrow('silinemez')
    await saveFaculty(admin.id, parse(name, [{ id: f.departments[0]!.id, name: 'Dolu', active: false }], f.id))
    expect((await find(name)).departments).toMatchObject([{ name: 'Dolu', active: false }])
  })

  it('aynı ad iki kez eklenemez, başka fakültenin bölümü taşınamaz', async () => {
    const admin = await makeUser([{ role: 'SYSTEM_ADMIN', eventId: null }])
    const name = `Tıp ${randomUUID()}`
    expect(await winners([1, 2, 3].map(() => saveFaculty(admin.id, parse(name, [{ name: 'X', active: true }]))))).toBe(1)
    await expect(saveFaculty(admin.id, parse(name.toLowerCase(), [{ name: 'X', active: true }]))).rejects.toMatchObject({ fields: { name: 'Bu fakülte zaten var.' } })
    const other = randomUUID()
    await expect(saveFaculty(admin.id, parse(other, [{ id: (await find(name)).departments[0]!.id, name: 'X', active: true }]))).rejects.toThrow('Bölüm bulunamadı')
    expect(await db.faculty.count({ where: { name: other } })).toBe(0)
    expect(() => parse('F', [{ name: 'Aynı', active: true }, { name: 'aynı', active: true }])).toThrow()
  })
})
