import { z } from 'zod'
import { getAttendanceReport } from '@/modules/camp/attendance'
import { ATTENDANCE_LABEL } from '@/modules/camp/schema'
import { audit } from '@/server/audit'
import { toCsv } from '@/server/csv'
import { AppError } from '@/server/errors'
import { respond } from '@/server/http'
import { requireUser } from '@/server/session'
import { dayTime } from '@/ui/format'

/** Devam çizelgesi. Yalnızca organizatör indirebilir; indirme kayda geçer. */
export const GET = (_request: Request, { params }: { params: Promise<{ id: string }> }) =>
  respond(async () => {
    const user = await requireUser()
    const id = z.uuid().safeParse((await params).id)
    const report = id.success ? await getAttendanceReport(user, id.data) : null
    if (!report || report.role !== 'manage') throw new AppError('NOT_FOUND', 'Etkinlik bulunamadı.')
    await audit({ actorId: user.id, eventId: report.event.id, action: 'devam.disa_aktarildi', entity: 'Event', entityId: report.event.id })
    const csv = toCsv([
      ['Ad soyad', ...report.trainings.map((t) => `${t.title} (${dayTime(t.startsAt)})`), 'Devam oranı (%)', 'Koşul'],
      ...report.rows.map((r) => [r.name, ...r.cells.map((c) => (c ? ATTENDANCE_LABEL[c] : '')), r.rate === null ? '' : String(r.rate).replace('.', ','), r.rate === null ? '' : r.ok ? 'Karşılıyor' : 'Karşılamıyor']),
    ])
    return new Response(csv, { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="devam-${report.event.slug}.csv"`, 'Cache-Control': 'private, no-store' } })
  })
