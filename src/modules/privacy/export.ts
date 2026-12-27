import { db } from '@/server/db'
import { rateLimit } from '@/server/rate-limit'
import { NOTICE_VERSION } from './policy'

/**
 * Kişinin kendi verileri. Başkalarına ait bilgi girmez; değerlendirme puanı ve notu da girmez, çünkü
 * onlar organizatörün görüşüdür ve ayrıca istenir. Kapsam her sorguda userId ile sınırlıdır.
 */
export async function exportMyData(userId: string) {
  await rateLimit(`verilerim:${userId}`, 10, 3600)
  const event = { select: { name: true, year: true } } as const
  const [user, applications, attendance, teams, inputs, posts, comments, questions, certificates, votes, notifications, sessions, files] = await Promise.all([
    db.user.findUniqueOrThrow({ where: { id: userId }, select: { name: true, email: true, taggable: true, emailVerifiedAt: true, createdAt: true, roles: { select: { role: true, event, createdAt: true } } } }),
    db.application.findMany({
      where: { userId },
      select: { event, status: true, fullName: true, studentNo: true, phone: true, classYear: true, gpa: true, category: true, submittedAt: true, noticeVersion: true, department: { select: { name: true, faculty: { select: { name: true } } } }, answers: { select: { value: true, field: { select: { label: true } } } }, revisions: { select: { number: true, data: true, createdAt: true } }, corrections: { select: { reason: true, status: true, decisionNote: true, createdAt: true } }, invitation: { select: { status: true, respondedAt: true } } },
    }),
    db.attendance.findMany({ where: { userId }, select: { status: true, method: true, createdAt: true, training: { select: { title: true, startsAt: true } } } }),
    db.teamMember.findMany({ where: { userId }, select: { category: true, team: { select: { name: true, event } } } }),
    db.inputEntry.findMany({ where: { userId }, select: { value: true, type: { select: { label: true } } } }),
    db.post.findMany({ where: { authorId: userId }, select: { event, caption: true, visibility: true, status: true, createdAt: true, videoUrl: true, _count: { select: { media: true } } } }),
    db.postComment.findMany({ where: { authorId: userId }, select: { body: true, createdAt: true } }),
    db.trainingQuestion.findMany({ where: { authorId: userId }, select: { body: true, createdAt: true } }),
    db.certificate.findMany({ where: { userId }, select: { number: true, title: true, eventName: true, issuedAt: true, revokedAt: true } }),
    db.vote.findMany({ where: { voterId: userId }, select: { game: { select: { title: true } } } }),
    db.notification.findMany({ where: { userId }, orderBy: { createdAt: 'desc' }, select: { title: true, body: true, createdAt: true, readAt: true } }),
    db.session.findMany({ where: { userId }, select: { userAgent: true, createdAt: true, lastSeenAt: true, revokedAt: true } }),
    db.storedFile.findMany({ where: { ownerId: userId }, select: { kind: true, originalName: true, size: true, createdAt: true } }),
  ])
  return {
    aciklama: 'Game Jam platformunda sana ait kayıtlar', olusturuldu: new Date(), aydinlatmaSurumu: NOTICE_VERSION,
    hesap: user, basvurular: applications, yoklama: attendance, takimlar: teams, yaraticiGirdiler: inputs, paylasimlar: posts, yorumlar: comments, sorular: questions, belgeler: certificates, oylar: votes, bildirimler: notifications, oturumlar: sessions, dosyalar: files,
  }
}
