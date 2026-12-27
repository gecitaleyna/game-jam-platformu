import { z } from 'zod'
import { getCertificateSample } from '@/modules/certificate/certificates'
import { KINDS } from '@/modules/certificate/defaults'
import { renderCertificate } from '@/modules/certificate/pdf'
import { AppError } from '@/server/errors'
import { respond } from '@/server/http'
import { pdfResponse } from '@/server/pdf'
import { rateLimit } from '@/server/rate-limit'
import { requireUser } from '@/server/session'

const schema = z.object({ eventId: z.uuid(), kind: z.enum(KINDS) })

/** Şablonun örnek kişiyle görünümü; numarası gerçek bir belgeye ait değildir. */
export const GET = (_request: Request, { params }: { params: Promise<{ eventId: string; kind: string }> }) =>
  respond(async () => {
    const user = await requireUser()
    const p = schema.safeParse(await params)
    if (!p.success) throw new AppError('NOT_FOUND', 'Şablon bulunamadı.')
    await rateLimit(`pdf:${user.id}`, 120, 600)
    return pdfResponse(await renderCertificate(await getCertificateSample(user, p.data.eventId, p.data.kind)), 'ornek-belge.pdf', true)
  })
