import { z } from 'zod'
import type { Prisma } from '@/generated/prisma/client'
import { db } from '@/server/db'
import { eventScope, type Grant } from '@/server/permissions'
import { GROUPS, type GroupId } from './labels'

const blank = (v: unknown) => (v === '' ? undefined : v)
const PAGE_SIZE = 30

/** Geçersiz süzgeç hata yerine yok sayılır. */
export const logFilterSchema = z.object({
  kisi: z.preprocess(blank, z.string().trim().max(80).optional()).catch(undefined),
  etkinlik: z.preprocess(blank, z.uuid().optional()).catch(undefined),
  konu: z.preprocess(blank, z.enum(Object.keys(GROUPS) as [GroupId, ...GroupId[]]).optional()).catch(undefined),
  gun: z.preprocess(blank, z.iso.date().optional()).catch(undefined),
  sayfa: z.coerce.number().int().min(1).max(10_000).catch(1),
})
export type LogFilter = z.infer<typeof logFilterSchema>

/** Sistem yöneticisi her kaydı, organizatör yalnızca kendi etkinliklerinin kayıtlarını görür. */
export async function listLog(grants: Grant[], f: LogFilter) {
  const scope = eventScope(grants, 'event:edit')
  if (scope !== 'all' && !scope.length) return null
  const from = f.gun && new Date(`${f.gun}T00:00:00+03:00`)
  const where: Prisma.AuditLogWhereInput = {
    AND: [
      scope === 'all' ? {} : { eventId: { in: scope } },
      f.etkinlik ? { eventId: f.etkinlik } : {},
      f.konu ? { OR: GROUPS[f.konu].of.map((p) => ({ action: { startsWith: `${p}.` } })) } : {},
      f.kisi ? { actor: { OR: [{ name: { contains: f.kisi, mode: 'insensitive' } }, { email: { contains: f.kisi.toLowerCase() } }] } } : {},
      from ? { createdAt: { gte: from, lt: new Date(+from + 86_400_000) } } : {},
    ],
  }
  const [total, rows, events] = await Promise.all([
    db.auditLog.count({ where }),
    db.auditLog.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: PAGE_SIZE, skip: (f.sayfa - 1) * PAGE_SIZE, include: { actor: { select: { name: true } }, event: { select: { name: true } } } }),
    db.event.findMany({ where: scope === 'all' ? {} : { id: { in: scope } }, orderBy: { applicationOpens: 'desc' }, select: { id: true, name: true } }),
  ])
  // Kime yapıldığı anlaşılsın diye kişi kayıtlarının adı eklenir.
  const people = await db.user.findMany({ where: { id: { in: rows.filter((r) => r.entity === 'User').map((r) => r.entityId) } }, select: { id: true, name: true } })
  const names = new Map(people.map((p) => [p.id, p.name]))
  return { rows: rows.map((r) => ({ ...r, target: r.entity === 'User' && r.entityId !== r.actorId ? names.get(r.entityId) : undefined })), total, events, pages: Math.max(1, Math.ceil(total / PAGE_SIZE)) }
}

/** { rol: 'JUDGE', eski: 2 } → "rol: JUDGE, eski: 2" */
export const describeData = (data: unknown) =>
  data && typeof data === 'object' ? Object.entries(data).filter(([, v]) => v !== null && typeof v !== 'object').map(([k, v]) => `${k.replaceAll('_', ' ')}: ${v}`).join(', ') : ''
