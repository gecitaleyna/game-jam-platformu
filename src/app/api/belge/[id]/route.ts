import { z } from 'zod'
import { getCertificateFile } from '@/modules/certificate/certificates'
import { renderCertificate } from '@/modules/certificate/pdf'
import { AppError } from '@/server/errors'
import { respond } from '@/server/http'
import { pdfResponse } from '@/server/pdf'
import { rateLimit } from '@/server/rate-limit'
import { requireUser } from '@/server/session'

export const GET = (_request: Request, { params }: { params: Promise<{ id: string }> }) =>
  respond(async () => {
    const user = await requireUser()
    const id = z.uuid().safeParse((await params).id)
    if (!id.success) throw new AppError('NOT_FOUND', 'Belge bulunamadı.')
    await rateLimit(`pdf:${user.id}`, 120, 600)
    const c = await getCertificateFile(user, id.data)
    return pdfResponse(await renderCertificate(c), `${c.number}.pdf`)
  })
