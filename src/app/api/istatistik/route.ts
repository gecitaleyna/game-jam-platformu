import { partsToXlsx, partToCsv, partToPdf } from '@/modules/report/export'
import { PARTS, reportFilterSchema, type PartId } from '@/modules/report/schema'
import { describeFilter, getPart, reportScope } from '@/modules/report/stats'
import { audit } from '@/server/audit'
import { AppError } from '@/server/errors'
import { respond } from '@/server/http'
import { pdfResponse } from '@/server/pdf'
import { requireUser } from '@/server/session'

/** ?bicim=xlsx bütün bölümleri tek dosyada verir; csv ve pdf yalnızca açık olan bölümü. */
export const GET = (request: Request) =>
  respond(async () => {
    const user = await requireUser()
    const query = Object.fromEntries(new URL(request.url).searchParams)
    const f = reportFilterSchema.parse(query)
    const scope = await reportScope(user, f)
    if (!scope) throw new AppError('NOT_FOUND', 'Rapor bulunamadı.')
    const kind = query.bicim === 'pdf' || query.bicim === 'csv' ? query.bicim : 'xlsx'
    const load = async (id: PartId) => ({ id, title: PARTS[id], ...(await getPart(user, id === 'yillar' ? scope.all : scope.events, id, f)) })
    const about = await describeFilter(scope, f)
    await audit({ actorId: user.id, eventId: scope.events.length === 1 ? scope.events[0]!.id : null, action: 'istatistik.disa_aktarildi', entity: 'Report', entityId: f.bolum, data: { bicim: kind, etkinlik: scope.events.length } })
    const headers = (type: string, ext: string) => ({ 'Content-Type': type, 'Content-Disposition': `attachment; filename="istatistik${kind === 'xlsx' ? '' : `-${f.bolum}`}.${ext}"`, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' })
    if (kind === 'pdf') return pdfResponse(await partToPdf(await load(f.bolum), about, user.name), `istatistik-${f.bolum}.pdf`)
    if (kind === 'csv') return new Response(partToCsv(await load(f.bolum), about), { headers: headers('text/csv; charset=utf-8', 'csv') })
    const parts = []
    for (const id of Object.keys(PARTS) as PartId[]) parts.push(await load(id))
    return new Response(partsToXlsx(parts, about) as Uint8Array<ArrayBuffer>, { headers: headers('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'xlsx') })
  })
