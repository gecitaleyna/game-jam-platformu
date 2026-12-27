import type { Prisma } from '@/generated/prisma/client'
import { audit } from '@/server/audit'
import { verifyPassword } from '@/server/crypto'
import { db, type Tx } from '@/server/db'
import { AppError } from '@/server/errors'
import { queueMail } from '@/server/mail'
import { rateLimit } from '@/server/rate-limit'
import type { Grant } from '@/server/permissions'
import { discard } from '../social/media'

export const GONE = 'Silinmiş hesap'

/** Dosya kayıtlarını siler ve depodan kaldırılacak anahtarları döndürür. Depo, işlem kesinleştikten sonra temizlenir. */
async function dropFiles(tx: Tx, where: Prisma.StoredFileWhereInput) {
  const files = await tx.storedFile.findMany({ where, select: { id: true, storageKey: true } })
  await tx.storedFile.deleteMany({ where: { id: { in: files.map((f) => f.id) } } })
  return files.map((f) => f.storageKey)
}

export async function dropTranscripts(tx: Tx, ids: string[], now = new Date()) {
  const apps = await tx.application.findMany({ where: { id: { in: ids }, transcriptId: { not: null } }, select: { id: true, transcriptId: true } })
  await tx.application.updateMany({ where: { id: { in: apps.map((a) => a.id) } }, data: { transcriptId: null, transcriptDeletedAt: now } })
  return dropFiles(tx, { id: { in: apps.map((a) => a.transcriptId!) } })
}

/**
 * Başvurunun kişisel kısmını siler. Bölüm, sınıf, kategori ve sonuç kalır: istatistikler bozulmaz ve
 * "daha önce kabul edilmedi" bilgisi sonraki başvuruda kullanılabilir.
 */
export async function anonymizeApplications(tx: Tx, ids: string[], now = new Date()) {
  const keys = await dropTranscripts(tx, ids, now)
  const where = { applicationId: { in: ids } }
  await tx.applicationAnswer.deleteMany({ where })
  await tx.applicationRevision.deleteMany({ where })
  await tx.correctionRequest.deleteMany({ where })
  await tx.review.updateMany({ where, data: { note: null } })
  await tx.application.updateMany({ where: { id: { in: ids } }, data: { fullName: null, studentNo: null, phone: null, gpa: null, anonymizedAt: now } })
  return keys
}

/** Silmenin önündeki engeli kullanıcıya söylenecek cümle olarak döndürür; engel yoksa null. */
export async function eraseBlocker(userId: string, tx: Tx = db, now = new Date()) {
  const running = { status: 'PUBLISHED' as const, resultsAt: { gt: now } }
  const [staff, paid, judged, taught, joined, invited] = [
    await tx.roleAssignment.count({ where: { userId, role: { not: 'PARTICIPANT' } } }),
    await tx.earning.count({ where: { staff: { userId } } }),
    await tx.juryReview.count({ where: { judgeId: userId } }),
    await tx.trainingStaff.count({ where: { userId } }),
    await tx.roleAssignment.count({ where: { userId, role: 'PARTICIPANT', event: running } }),
    await tx.invitation.count({ where: { application: { userId }, event: running, OR: [{ status: 'ACCEPTED' }, { status: 'PENDING', expiresAt: { gt: now } }] } }),
  ]
  if (staff || paid || judged || taught) return 'Bu hesap bir etkinlikte görev aldı. Eğitim, puan ve ödeme kayıtları saklanmak zorunda olduğu için silme talebini organizatöre ilet.'
  if (joined || invited) return 'Süren bir etkinlikte yerin var. Önce organizatöre yazıp etkinlikten ayrıl ya da davetini reddet.'
  return null
}

/** Kişi kendi hesabını siler. Süren etkinlikteki başvurusu tamamen, biten etkinliktekinin yalnızca kişisel kısmı silinir. */
export async function eraseAccount(actor: { id: string; roles: Grant[] }, password: string) {
  await rateLimit(`hesap-sil:${actor.id}`, 5, 900)
  const before = await db.user.findUniqueOrThrow({ where: { id: actor.id } })
  if (!(await verifyPassword(before.passwordHash, password))) throw new AppError('INVALID', 'İşaretli alanları düzelt.', { parola: 'Parola hatalı.' })

  const keys = await db.$transaction(
    async (tx) => {
      const userId = actor.id
      const now = new Date()
      // Seçim ve davet işlemleriyle aynı kilit; aynı anda verilen davet ile silme çakışamaz.
      await tx.$queryRaw`SELECT 1 FROM "Event" WHERE "id" IN (SELECT "eventId" FROM "Application" WHERE "userId" = ${userId}::uuid UNION SELECT "eventId" FROM "RoleAssignment" WHERE "userId" = ${userId}::uuid) ORDER BY "id" FOR UPDATE`
      await tx.$queryRaw`SELECT 1 FROM "User" WHERE "id" = ${userId}::uuid FOR UPDATE`
      const user = await tx.user.findUniqueOrThrow({ where: { id: userId } })
      if (user.anonymizedAt) throw new AppError('CONFLICT', 'Bu hesap zaten silinmiş.')
      const blocker = await eraseBlocker(userId, tx, now)
      if (blocker) throw new AppError('CONFLICT', blocker)
      await tx.$executeRaw`SET LOCAL app.kvkk_silme = 'on'`

      const apps = await tx.application.findMany({ where: { userId }, select: { id: true, event: { select: { status: true, resultsAt: true } } } })
      const over = (e: { status: string; resultsAt: Date }) => e.status === 'ARCHIVED' || e.resultsAt <= now
      const open = apps.filter((a) => !over(a.event)).map((a) => a.id)
      const files = await anonymizeApplications(tx, apps.map((a) => a.id), now)
      await tx.application.deleteMany({ where: { id: { in: open } } })

      const posts = { post: { authorId: userId } }
      const media = await tx.postMedia.findMany({ where: posts, select: { fileId: true, thumbId: true } })
      await tx.post.deleteMany({ where: { authorId: userId } })
      files.push(...(await dropFiles(tx, { id: { in: media.flatMap((m) => [m.fileId, ...(m.thumbId ? [m.thumbId] : [])]) } })))
      files.push(...(await dropFiles(tx, { ownerId: userId, kind: 'TRANSCRIPT' })))
      await tx.postComment.deleteMany({ where: { authorId: userId } })
      for (const table of [tx.postPerson, tx.postLike, tx.notification, tx.inputEntry, tx.session, tx.authToken]) await (table as typeof tx.session).deleteMany({ where: { userId } })

      // Oyunun yapanlar listesinde görevi kalır, adı kalkar; teslim edilen sürümlerin kopyasında da.
      const versions = await tx.gameVersion.findMany({ where: { game: { credits: { some: { userId } } } }, select: { id: true, snapshot: true } })
      for (const v of versions) {
        const snapshot = v.snapshot as { credits?: { userId?: string; name: string }[] }
        await tx.gameVersion.update({ where: { id: v.id }, data: { snapshot: { ...snapshot, credits: snapshot.credits?.map((c) => (c.userId === userId ? { ...c, name: GONE } : c)) } as Prisma.InputJsonValue } })
      }
      await tx.gameCredit.updateMany({ where: { userId }, data: { name: GONE } })

      // Adı silinen belge artık kimseyi göstermez, bu yüzden iptal edilir.
      await tx.certificate.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: now, revokedById: userId, revokeReason: 'Sahibi hesabını sildi.' } })
      await tx.certificate.updateMany({ where: { userId }, data: { personName: GONE } })

      await tx.emailOutbox.deleteMany({ where: { recipient: user.email, status: { not: 'SENT' } } })
      await tx.emailOutbox.updateMany({ where: { recipient: user.email }, data: { recipient: 'silindi', subject: 'Silindi', body: '', lastError: null } })
      await tx.user.update({ where: { id: userId }, data: { name: GONE, email: `${userId}@silindi.invalid`, passwordHash: null, status: 'DISABLED', emailVerifiedAt: null, anonymizedAt: now } })
      await audit({ actorId: null, action: 'hesap.silindi', entity: 'User', entityId: userId, data: { basvuru: apps.length } }, tx)
      await queueMail(tx, { dedupeKey: `hesap-silindi:${userId}`, to: user.email, subject: 'Hesabın silindi', body: `Merhaba ${user.name},\n\nHesabın ve kişisel verilerin silindi. Belgelerin iptal edildi, oturumların kapatıldı.\n\nBu işlemi sen yapmadıysan etkinliğin iletişim adresine hemen yaz.` })
      return files
    },
    { timeout: 20_000 },
  )
  await discard(keys)
}
