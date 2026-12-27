import { z } from 'zod'
import { getPayBoard } from '@/modules/camp/pay'
import { EARNING_LABEL, TEACHING_LABEL } from '@/modules/camp/schema'
import { audit } from '@/server/audit'
import { toCsv } from '@/server/csv'
import { AppError } from '@/server/errors'
import { respond } from '@/server/http'
import { requireUser } from '@/server/session'
import { dayTime, dayYear, decimal } from '@/ui/format'

/** Ödeme ve maliyet raporu. */
export const GET = (_request: Request, { params }: { params: Promise<{ id: string }> }) =>
  respond(async () => {
    const user = await requireUser()
    const id = z.uuid().safeParse((await params).id)
    const board = id.success ? await getPayBoard(user, id.data) : null
    if (!board) throw new AppError('NOT_FOUND', 'Etkinlik bulunamadı.')
    await audit({ actorId: user.id, eventId: board.event.id, action: 'hakedis.disa_aktarildi', entity: 'Event', entityId: board.event.id })
    const tl = (k: number | null | undefined) => (k == null ? '' : decimal(k / 100))
    const csv = toCsv([
      ['Ad soyad', 'Görev', 'Eğitim', 'Tarih', 'Planlanan (dk)', 'Gerçekleşen (dk)', 'Onaylanan (dk)', 'Saatlik ücret (TL)', 'Hakediş (TL)', 'Durum', 'Ödeme tarihi', 'Ödeme açıklaması', 'Düzeltme sayısı'],
      ...board.rows.map(({ user: u, role, training: t, planned, earning: e }) => [
        u.name, TEACHING_LABEL[role], t.title, dayTime(t.startsAt), planned, e?.actualMinutes, e?.approvedMinutes, tl(e?.hourlyKurus), tl(e?.amountKurus), e ? EARNING_LABEL[e.status] : 'Süre bildirilmedi', e?.paidAt && dayYear(e.paidAt), e?.paymentNote, e?.corrections.length || '',
      ]),
      [], ['Kişi', 'Toplam süre (dk)', 'Toplam hakediş (TL)', 'Ödenen (TL)'],
      ...board.people.map((p) => [p.name, p.minutes, tl(p.amount), tl(p.paid)]),
      ['Etkinlik toplamı', '', tl(board.total), tl(board.paid)],
    ])
    return new Response(csv, { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="hakedis-${board.event.slug}.csv"`, 'Cache-Control': 'private, no-store' } })
  })
