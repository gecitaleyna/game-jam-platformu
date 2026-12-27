import type { Prisma } from '@/generated/prisma/client'
import { db, type Tx } from './db'

type Entry = {
  actorId: string | null
  eventId?: string | null
  action: string
  entity: string
  entityId: string
  /** Parola, belirteç, telefon gibi gizli bilgi yazılmaz. */
  data?: Prisma.InputJsonValue
}

export const audit = (entry: Entry, tx: Tx = db) => tx.auditLog.create({ data: entry })
