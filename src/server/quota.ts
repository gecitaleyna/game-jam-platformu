import { db } from './db'
import { env } from './env'
import { AppError } from './errors'

const MB = 1024 * 1024
/** Bir kişinin tek etkinlikte kullanabileceği alan; oyun sürümleri dahil. */
export const OWNER_LIMIT_MB = 500

export async function storageUsage(ownerId?: string, eventId?: string) {
  const [row] = await db.$queryRaw<{ total: bigint; own: bigint }[]>`
    SELECT COALESCE(sum("size"), 0)::bigint AS "total",
           COALESCE(sum("size") FILTER (WHERE "ownerId" = ${ownerId ?? null}::uuid AND "eventId" = ${eventId ?? null}::uuid), 0)::bigint AS "own"
    FROM (
      SELECT "size", "ownerId", "eventId" FROM "StoredFile"
      UNION ALL
      SELECT a."size", v."submittedById", g."eventId" FROM "GameAsset" a JOIN "GameVersion" v ON v."id" = a."versionId" JOIN "Game" g ON g."id" = v."gameId"
    ) f`
  return { total: Number(row!.total), own: Number(row!.own), limit: env().STORAGE_LIMIT_MB * MB }
}

/** Dosya yazılmadan önce çağrılır: tek kişi ya da toplam depo sınırı aşamaz. */
export async function assertSpace(ownerId: string, eventId: string, bytes: number) {
  const { total, own, limit } = await storageUsage(ownerId, eventId)
  if (own + bytes > OWNER_LIMIT_MB * MB) throw new AppError('CONFLICT', `Bu etkinlikte kullanabileceğin ${OWNER_LIMIT_MB} MB'lık alan doldu.`)
  if (total + bytes > limit) {
    console.error('[depo] Toplam depolama sınırı doldu.')
    throw new AppError('CONFLICT', 'Depolama alanı doldu. Organizatörle iletişime geç.')
  }
}
