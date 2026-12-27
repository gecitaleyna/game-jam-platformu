import 'server-only'
import type { z } from 'zod'
import { audit } from '@/server/audit'
import { db, type Tx } from '@/server/db'
import { AppError } from '@/server/errors'
import type { facultySchema } from './schema'

/** Liste ortaktır: aynı anda iki kayıt birbirini ezmesin diye sıraya girer. */
const lockList = (tx: Tx) => tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('fakulteler'))`

export const listFaculties = () =>
  db.faculty.findMany({ orderBy: { name: 'asc' }, include: { departments: { orderBy: { name: 'asc' }, include: { _count: { select: { applications: true } } } } } })

/** Başvurusu olan bölüm silinmez, formdan gizlenir; eski başvurular ve istatistikler bölümünü korur. */
export const saveFaculty = (actorId: string, { facultyId, name, liste }: z.infer<typeof facultySchema>) =>
  db.$transaction(async (tx) => {
    await lockList(tx)
    if (await tx.faculty.count({ where: { name: { equals: name, mode: 'insensitive' }, ...(facultyId && { id: { not: facultyId } }) } })) throw new AppError('INVALID', 'İşaretli alanları düzelt.', { name: 'Bu fakülte zaten var.' })
    const found = facultyId ? await tx.faculty.findUnique({ where: { id: facultyId }, include: { departments: { include: { _count: { select: { applications: true } } } } } }) : null
    if (facultyId && !found) throw new AppError('NOT_FOUND', 'Fakülte bulunamadı.')
    const { id } = found ? await tx.faculty.update({ where: { id: found.id }, data: { name } }) : await tx.faculty.create({ data: { name } })
    const existing = found?.departments ?? []
    for (const d of existing) {
      const next = liste.find((l) => l.id === d.id)
      if (!next && d._count.applications) throw new AppError('CONFLICT', `“${d.name}” bölümünden ${d._count.applications} başvuru var, silinemez. Formda görünmesin istersen işaretini kaldır.`)
      if (!next) await tx.department.delete({ where: { id: d.id } })
      else await tx.department.update({ where: { id: d.id }, data: { name: `#${d.id}` } })
    }
    for (const l of liste) {
      if (l.id && !existing.some((d) => d.id === l.id)) throw new AppError('NOT_FOUND', 'Bölüm bulunamadı.')
      const data = { name: l.name, active: l.active }
      if (l.id) await tx.department.update({ where: { id: l.id }, data })
      else await tx.department.create({ data: { ...data, facultyId: id } })
    }
    await audit({ actorId, action: found ? 'fakulte.guncellendi' : 'fakulte.eklendi', entity: 'Faculty', entityId: id, data: { ad: name, bolum: liste.length } }, tx)
  })

export const deleteFaculty = (actorId: string, facultyId: string) =>
  db.$transaction(async (tx) => {
    await lockList(tx)
    const found = await tx.faculty.findUnique({ where: { id: facultyId } })
    if (!found) throw new AppError('NOT_FOUND', 'Fakülte bulunamadı.')
    if (await tx.application.count({ where: { department: { facultyId } } })) throw new AppError('CONFLICT', 'Bu fakülteden başvuru var, silinemez.')
    await tx.department.deleteMany({ where: { facultyId } })
    await tx.faculty.delete({ where: { id: facultyId } })
    await audit({ actorId, action: 'fakulte.silindi', entity: 'Faculty', entityId: facultyId, data: { ad: found.name } }, tx)
  })
