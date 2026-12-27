import { db } from './db'
import { AppError } from './errors'

/**
 * Sayaç PostgreSQL'de tek atomik ifadeyle artar. Sunucusuz ortamda bellek paylaşılmadığı
 * için bellek içi sayaç kullanılamaz.
 */
export async function rateLimit(key: string, max: number, windowSeconds: number) {
  const [row] = await db.$queryRaw<{ count: number }[]>`
    INSERT INTO "RateLimit" ("key", "count", "windowEnds")
    VALUES (${key}, 1, now() + make_interval(secs => ${windowSeconds}::double precision))
    ON CONFLICT ("key") DO UPDATE SET
      "count" = CASE WHEN "RateLimit"."windowEnds" < now() THEN 1 ELSE "RateLimit"."count" + 1 END,
      "windowEnds" = CASE WHEN "RateLimit"."windowEnds" < now() THEN excluded."windowEnds" ELSE "RateLimit"."windowEnds" END
    RETURNING "count"`
  if (!row || row.count > max) {
    throw new AppError('RATE_LIMITED', 'Çok fazla deneme yapıldı. Bir süre bekleyip yeniden dene.')
  }
}

export const clearRateLimit = (key: string) => db.rateLimit.deleteMany({ where: { key } })
