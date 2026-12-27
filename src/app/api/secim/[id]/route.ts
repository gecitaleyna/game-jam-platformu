import { z } from 'zod'
import { CATEGORY_LABEL } from '@/modules/application/schema'
import { getSelectionBoard } from '@/modules/selection/queries'
import { INVITE_LABEL, OUTCOME_LABEL } from '@/modules/selection/schema'
import { liveStatus } from '@/modules/selection/service'
import { audit } from '@/server/audit'
import { toCsv } from '@/server/csv'
import { AppError } from '@/server/errors'
import { respond } from '@/server/http'
import { requireUser } from '@/server/session'

/** Aday listesini Excel'in açabildiği CSV olarak indirir. Dışa aktarma kayda geçer. */
export const GET = (_request: Request, { params }: { params: Promise<{ id: string }> }) =>
  respond(async () => {
    const user = await requireUser()
    const id = z.uuid().safeParse((await params).id)
    const board = id.success ? await getSelectionBoard(user.roles, user.id, id.data) : null
    if (!board) throw new AppError('NOT_FOUND', 'Etkinlik bulunamadı.')
    await audit({ actorId: user.id, eventId: board.event.id, action: 'liste.disa_aktarildi', entity: 'Event', entityId: board.event.id })
    const csv = toCsv([
      ['Kategori', 'Sıra', 'Ad soyad', 'Öğrenci no', 'Bölüm', 'Sınıf', 'Ortalama', 'Puan', 'Liste', 'Gerekçe', 'Katılım'],
      ...board.rows.map((r) => [
        CATEGORY_LABEL[r.category], r.hidden ? '' : r.rank, r.app.fullName, r.app.studentNo, r.app.department?.name, r.app.classYear, String(r.app.gpa).replace('.', ','),
        r.hidden ? 'Gizli' : String(r.total).replace('.', ','), r.app.selection && OUTCOME_LABEL[r.app.selection.outcome], r.app.selection?.reason,
        r.app.invitation && INVITE_LABEL[liveStatus(r.app.invitation)],
      ]),
    ])
    return new Response(csv, { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="aday-listesi-${board.event.slug}.csv"`, 'Cache-Control': 'private, no-store' } })
  })
