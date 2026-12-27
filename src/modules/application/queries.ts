import { z } from 'zod'
import type { Prisma } from '@/generated/prisma/client'
import { db } from '@/server/db'
import { eventScope, type Grant } from '@/server/permissions'

const blank = (v: unknown) => (v === '' ? undefined : v)
const PAGE_SIZE = 20

/** Adres çubuğundan gelen filtreler; geçersiz değer hata yerine yok sayılır. */
export const listFilterSchema = z.object({
  q: z.preprocess(blank, z.string().trim().max(80).optional()).catch(undefined),
  etkinlik: z.preprocess(blank, z.uuid().optional()).catch(undefined),
  kategori: z.preprocess(blank, z.enum(['PROGRAMMER', 'DESIGNER']).optional()).catch(undefined),
  sinif: z.preprocess(blank, z.coerce.number().int().min(1).max(6).optional()).catch(undefined),
  ortalama: z.preprocess(blank, z.coerce.number().min(0).max(4).optional()).catch(undefined),
  talep: z.preprocess(blank, z.literal('1').optional()).catch(undefined),
  sirala: z.enum(['yeni', 'ortalama', 'ad']).catch('yeni'),
  sayfa: z.coerce.number().int().min(1).max(10_000).catch(1),
})
export type ListFilter = z.infer<typeof listFilterSchema>

const ORDER: Record<ListFilter['sirala'], Prisma.ApplicationOrderByWithRelationInput[]> = {
  yeni: [{ submittedAt: 'desc' }, { id: 'desc' }],
  ortalama: [{ gpa: 'desc' }, { id: 'desc' }],
  ad: [{ fullName: 'asc' }, { id: 'desc' }],
}

export async function listApplications(grants: Grant[], f: ListFilter) {
  const scope = eventScope(grants, 'application:read')
  const inScope: Prisma.ApplicationWhereInput = scope === 'all' ? {} : { eventId: { in: scope } }
  const where: Prisma.ApplicationWhereInput = {
    AND: [
      inScope,
      { status: { not: 'DRAFT' } },
      f.etkinlik ? { eventId: f.etkinlik } : {},
      f.kategori ? { category: f.kategori } : {},
      f.sinif ? { classYear: f.sinif } : {},
      f.ortalama ? { gpa: { gte: f.ortalama } } : {},
      f.talep ? { corrections: { some: { status: 'PENDING' } } } : {},
      f.q ? { OR: [{ fullName: { contains: f.q, mode: 'insensitive' } }, { studentNo: { startsWith: f.q } }] } : {},
    ],
  }
  const [total, rows, events] = await Promise.all([
    db.application.count({ where }),
    db.application.findMany({
      where, orderBy: ORDER[f.sirala], take: PAGE_SIZE, skip: (f.sayfa - 1) * PAGE_SIZE,
      select: {
        id: true, fullName: true, studentNo: true, classYear: true, gpa: true, category: true, status: true, submittedAt: true,
        department: { select: { name: true } }, event: { select: { name: true } },
        corrections: { where: { status: 'PENDING' }, select: { id: true } },
      },
    }),
    db.event.findMany({ where: scope === 'all' ? {} : { id: { in: scope } }, select: { id: true, name: true }, orderBy: { applicationOpens: 'desc' } }),
  ])
  return { rows, total, pages: Math.max(1, Math.ceil(total / PAGE_SIZE)), events }
}

/** Kapsam koşulu sorgunun içindedir: yetkisiz kimlik "bulunamadı" döner. */
export function getApplicationFor(grants: Grant[], id: string) {
  const scope = eventScope(grants, 'application:read')
  return db.application.findFirst({
    where: { id, status: { not: 'DRAFT' }, ...(scope === 'all' ? {} : { eventId: { in: scope } }) },
    include: {
      event: true,
      department: { include: { faculty: true } },
      transcript: { select: { id: true, originalName: true, size: true } },
      answers: { include: { field: true }, orderBy: { field: { position: 'asc' } } },
      corrections: { orderBy: { createdAt: 'desc' }, include: { decidedBy: { select: { name: true } } } },
      revisions: { orderBy: { number: 'desc' }, select: { id: true, number: true, createdAt: true } },
      user: { select: { email: true } },
    },
  })
}
