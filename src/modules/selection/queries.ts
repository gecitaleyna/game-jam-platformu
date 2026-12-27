import { db } from '@/server/db'
import { can, type Grant } from '@/server/permissions'
import { weighted } from './rank'
import { findPreviouslyRejected, loadRanking } from './service'

export async function getSelectionBoard(grants: Grant[], userId: string, eventId: string) {
  if (!can(grants, 'application:read', eventId)) return null
  const event = await db.event.findUnique({ where: { id: eventId } })
  if (!event) return null
  const [ranking, apps, mails] = await Promise.all([
    loadRanking(db, event),
    db.application.findMany({
      where: { eventId, status: { not: 'DRAFT' } },
      select: {
        id: true, fullName: true, studentNo: true, classYear: true, gpa: true, department: { select: { name: true } }, selection: true, invitation: true,
        reviews: { where: { reviewerId: userId }, select: { id: true } },
      },
    }),
    db.emailOutbox.groupBy({ by: ['status'], where: { eventId }, _count: true }),
  ])
  const byId = new Map(apps.map((a) => [a.id, a]))
  const rows = ranking.map((r) => {
    const app = byId.get(r.id)!
    // Organizatörler birbirinden etkilenmesin: puanlamadığın adayın toplamını liste çıkana kadar göremezsin.
    const hidden = r.reviewCount > 0 && !app.reviews.length && !app.selection
    return { ...r, ...(hidden && { rank: 0, total: 0, base: 0 }), app, mine: app.reviews.length > 0, hidden }
  })
  // Gizli adaylar puan sırasıyla dizilseydi sıradan puanları tahmin edilebilirdi.
  const blind = (r: (typeof rows)[number]) => Number(r.hidden || !r.reviewCount)
  rows.sort((a, b) => blind(a) - blind(b) || (blind(a) ? (a.app.fullName ?? '').localeCompare(b.app.fullName ?? '', 'tr') : a.rank - b.rank))
  return { event, rows, mails: Object.fromEntries(mails.map((m) => [m.status, m._count])) as Partial<Record<'PENDING' | 'SENDING' | 'SENT' | 'FAILED', number>> }
}

/** Aday sayfasındaki puanlama bölümü. Başkalarının puanı, kendi puanını verene kadar gizlidir. */
export async function getReviewPanel(userId: string, application: { id: string; eventId: string }) {
  const [criteria, reviews, rejected, selection] = await Promise.all([
    db.criterion.findMany({ where: { eventId: application.eventId }, orderBy: { position: 'asc' } }),
    db.review.findMany({ where: { applicationId: application.id }, include: { scores: true, reviewer: { select: { id: true, name: true } } }, orderBy: { createdAt: 'asc' } }),
    findPreviouslyRejected(db, application.eventId),
    db.selection.findUnique({ where: { applicationId: application.id }, include: { decidedBy: { select: { name: true } } } }),
  ])
  const mine = reviews.find((r) => r.reviewer.id === userId)
  const others = reviews.filter((r) => r.reviewer.id !== userId)
  return {
    criteria, mine, selection,
    previouslyRejected: rejected.has(application.id),
    othersCount: others.length,
    others: mine || selection ? others.map((r) => ({ id: r.id, name: r.reviewer.name, note: r.note, total: weighted(r.scores, criteria) })) : null,
  }
}

export const listEventMails = (eventId: string, take = 50) =>
  db.emailOutbox.findMany({
    where: { eventId }, orderBy: [{ status: 'desc' }, { createdAt: 'desc' }], take,
    select: { id: true, recipient: true, subject: true, status: true, attempts: true, lastError: true, createdAt: true, sentAt: true },
  })
