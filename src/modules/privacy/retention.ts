import { audit } from '@/server/audit'
import { db } from '@/server/db'
import { dropStaleParts } from '@/server/upload'
import { discard } from '../social/media'
import { anonymizeApplications, dropTranscripts } from './erase'
import { KEEP } from './policy'

const DAY = 86_400_000
const BATCH = 200

/** Süresi dolan başvurular. Ay hesabı PostgreSQL'dedir; 31 Ocak + 1 ay gibi durumlar doğru kapanır. */
const due = async (column: 'transcript' | 'personal', now: Date) => {
  const rows =
    column === 'transcript'
      ? await db.$queryRaw<{ id: string }[]>`
          SELECT a."id" FROM "Application" a JOIN "Event" e ON e."id" = a."eventId"
          WHERE a."transcriptId" IS NOT NULL AND e."resultsAt" + make_interval(months => e."transcriptKeepMonths") <= ${now} ORDER BY a."id" LIMIT ${BATCH}`
      : await db.$queryRaw<{ id: string }[]>`
          SELECT a."id" FROM "Application" a JOIN "Event" e ON e."id" = a."eventId"
          WHERE a."anonymizedAt" IS NULL AND e."resultsAt" + make_interval(months => CASE WHEN a."status" = 'DRAFT' THEN 1 ELSE e."personalKeepMonths" END) <= ${now} ORDER BY a."id" LIMIT ${BATCH}`
  return rows.map((r) => r.id)
}

const ago = (now: Date, days: number) => new Date(+now - days * DAY)
const orphan = (now: Date) => ({ kind: 'TRANSCRIPT' as const, application: null, createdAt: { lt: ago(now, KEEP.orphanFileDays) } })
const unverified = (now: Date) => ({ status: 'PENDING' as const, createdAt: { lt: ago(now, KEEP.unverifiedDays) }, applications: { none: {} }, roles: { none: {} }, files: { none: {} } })

/** Zamanlanmış temizlik. Her çağrı en çok BATCH kayıt işler; kalanı sonraki çağrıya kalır. */
export async function runRetention(now = new Date()) {
  const keys = await db.$transaction(
    async (tx) => {
      const transcripts = await due('transcript', now)
      const personal = await due('personal', now)
      const files = [...(await dropTranscripts(tx, transcripts, now)), ...(await anonymizeApplications(tx, personal, now))]
      const lost = await tx.storedFile.findMany({ where: orphan(now), take: BATCH, select: { id: true, storageKey: true } })
      await tx.storedFile.deleteMany({ where: { id: { in: lost.map((f) => f.id) } } })
      if (transcripts.length + personal.length) await audit({ actorId: null, action: 'veri.temizlendi', entity: 'Application', entityId: 'toplu', data: { transkript: transcripts.length, basvuru: personal.length } }, tx)
      return { transcripts: transcripts.length, personal: personal.length, files: [...files, ...lost.map((f) => f.storageKey)] }
    },
    { timeout: 20_000 },
  )
  await discard(keys.files)

  const old = ago(now, KEEP.sessionDays)
  const [accounts, sessions, tokens, limits, mail, logs] = await Promise.all([
    db.user.deleteMany({ where: unverified(now) }),
    db.session.deleteMany({ where: { OR: [{ expiresAt: { lt: old } }, { revokedAt: { lt: old } }] } }),
    db.authToken.deleteMany({ where: { expiresAt: { lt: old } } }),
    db.rateLimit.deleteMany({ where: { windowEnds: { lt: ago(now, 2) } } }),
    // Satır, aynı e-postanın ikinci kez gitmesini önlediği için kalır; adres ve konu silinir.
    db.emailOutbox.updateMany({ where: { status: { in: ['SENT', 'FAILED'] }, createdAt: { lt: ago(now, KEEP.mailDays) }, recipient: { not: 'silindi' } }, data: { recipient: 'silindi', subject: 'Silindi', body: '', lastError: null } }),
    db.auditLog.deleteMany({ where: { createdAt: { lt: ago(now, KEEP.auditDays + 1) } } }),
  ])
  return { transcripts: keys.transcripts, applications: keys.personal, files: keys.files.length, accounts: accounts.count, sessions: sessions.count, tokens: tokens.count, limits: limits.count, mail: mail.count, logs: logs.count, parts: await dropStaleParts(now) }
}

/** Yönetici ekranı: sıradaki temizlikte ne silinecek, etkinliklerin süresi ne zaman doluyor? */
export async function retentionOverview() {
  return db.$queryRaw<{ id: string; name: string; transcripts: number; personal: number; transcriptsUntil: Date; personalUntil: Date }[]>`
    SELECT e."id", e."name",
      count(a."transcriptId")::int AS "transcripts",
      (count(a."id") FILTER (WHERE a."anonymizedAt" IS NULL AND a."status" <> 'DRAFT'))::int AS "personal",
      e."resultsAt" + make_interval(months => e."transcriptKeepMonths") AS "transcriptsUntil",
      e."resultsAt" + make_interval(months => e."personalKeepMonths") AS "personalUntil"
    FROM "Event" e LEFT JOIN "Application" a ON a."eventId" = e."id"
    WHERE e."status" <> 'DRAFT' GROUP BY e."id" ORDER BY e."resultsAt"`
}
