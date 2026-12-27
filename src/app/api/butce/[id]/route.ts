import { z } from 'zod'
import { getBudget } from '@/modules/finance/budget'
import { renderBudget } from '@/modules/finance/report-pdf'
import { BUDGET_LABEL } from '@/modules/finance/schema'
import { audit } from '@/server/audit'
import { toCsv } from '@/server/csv'
import { AppError } from '@/server/errors'
import { respond } from '@/server/http'
import { pdfResponse } from '@/server/pdf'
import { requireUser } from '@/server/session'
import { dayYear, decimal } from '@/ui/format'

/** Etkinlik maliyet raporu; ?bicim=pdf ya da varsayılan CSV. */
export const GET = (request: Request, { params }: { params: Promise<{ id: string }> }) =>
  respond(async () => {
    const user = await requireUser()
    const id = z.uuid().safeParse((await params).id)
    const b = id.success ? await getBudget(user, id.data) : null
    if (!b) throw new AppError('NOT_FOUND', 'Etkinlik bulunamadı.')
    const pdf = new URL(request.url).searchParams.get('bicim') === 'pdf'
    await audit({ actorId: user.id, eventId: b.event.id, action: 'butce.disa_aktarildi', entity: 'Event', entityId: b.event.id, data: { bicim: pdf ? 'pdf' : 'csv' } })
    if (pdf) return pdfResponse(await renderBudget(b, user.name), `butce-${b.event.slug}.pdf`)
    const tl = (k: number) => decimal(k / 100)
    const csv = toCsv([
      ['Tür', 'Kategori', 'Planlanan (TL)', 'Gerçekleşen (TL)', 'Fark (TL)'],
      ...b.lines.map((l) => [BUDGET_LABEL[l.kind], l.name, tl(l.planned), tl(l.actual), tl(l.actual - l.planned)]),
      ['Gelir toplamı', '', tl(b.income.planned), tl(b.income.actual)], ['Gider toplamı', '', tl(b.expense.planned), tl(b.expense.actual)], ['Gelir gider farkı', '', tl(b.net.planned), tl(b.net.actual)],
      [], ['Tarih', 'Tür', 'Kategori', 'Açıklama', 'Tutar (TL)', 'Kaydeden'],
      ...b.entries.map((e) => [dayYear(e.occurredAt), BUDGET_LABEL[e.category.kind], e.category.name, e.description, tl(e.amountKurus), e.createdBy.name]),
    ])
    return new Response(csv, { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="butce-${b.event.slug}.csv"`, 'Cache-Control': 'private, no-store' } })
  })
