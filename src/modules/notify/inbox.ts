import { db } from '@/server/db'
import { AppError } from '@/server/errors'

export const INBOX_PAGE = 20

/** Her sorgu kişinin kendi kimliğiyle sınırlıdır; başkasının bildirimi istenemez. */
export async function listNotifications(userId: string, { unread, page }: { unread: boolean; page: number }) {
  const where = { userId, ...(unread && { readAt: null }) }
  const [rows, total] = await Promise.all([
    db.notification.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (page - 1) * INBOX_PAGE, take: INBOX_PAGE, include: { event: { select: { name: true } } } }),
    db.notification.count({ where }),
  ])
  return { rows, pages: Math.ceil(total / INBOX_PAGE) }
}
export const unreadCount = (userId: string) => db.notification.count({ where: { userId, readAt: null } })

/** Okundu sayar ve götüreceği adresi döner. İlk okuma zamanı korunur. */
export async function openNotification(userId: string, id: string) {
  const row = await db.notification.findFirst({ where: { id, userId } })
  if (!row) throw new AppError('NOT_FOUND', 'Bildirim bulunamadı.')
  if (!row.readAt) await db.notification.updateMany({ where: { id, userId, readAt: null }, data: { readAt: new Date() } })
  return row.path ?? '/panel/bildirimler'
}
export const markAllRead = async (userId: string) => (await db.notification.updateMany({ where: { userId, readAt: null }, data: { readAt: new Date() } })).count

/** Duyurular sayfasında görülen duyurular okunmuş sayılır. */
export const markAnnouncementsRead = (userId: string, ids: string[]) => db.notification.updateMany({ where: { userId, announcementId: { in: ids }, readAt: null }, data: { readAt: new Date() } })
