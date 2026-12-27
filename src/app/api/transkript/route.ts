import { z } from 'zod'
import { uploadTranscript } from '@/modules/application/service'
import { AppError } from '@/server/errors'
import { assertSameOrigin, respond } from '@/server/http'
import { MAX_TRANSCRIPT_BYTES } from '@/server/pdf-check'
import { requireUser } from '@/server/session'
import { readUpload } from '@/server/upload'

export const POST = (request: Request) =>
  respond(async () => {
    assertSameOrigin(request)
    const user = await requireUser()
    const form = await readUpload(request, user.id, MAX_TRANSCRIPT_BYTES, 'Dosya 10 MB sınırını aşıyor.')
    const file = form.get('dosya')
    const eventId = z.uuid().safeParse(form.get('eventId'))
    if (!(file instanceof File) || !eventId.success) throw new AppError('INVALID', 'Dosya seçilmedi.')
    return Response.json(await uploadTranscript(user, eventId.data, file.name, new Uint8Array(await file.arrayBuffer())))
  })
