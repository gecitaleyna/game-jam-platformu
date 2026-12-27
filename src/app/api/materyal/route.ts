import { z } from 'zod'
import { MAX_MATERIAL_BYTES, uploadMaterial } from '@/modules/camp/training'
import { AppError } from '@/server/errors'
import { assertSameOrigin, respond } from '@/server/http'
import { requireUser } from '@/server/session'
import { readUpload } from '@/server/upload'

export const POST = (request: Request) =>
  respond(async () => {
    assertSameOrigin(request)
    const user = await requireUser()
    const form = await readUpload(request, user.id, MAX_MATERIAL_BYTES, 'Dosya 20 MB sınırını aşıyor.')
    const file = form.get('dosya')
    const id = z.uuid().safeParse(form.get('trainingId'))
    if (!(file instanceof File) || !id.success) throw new AppError('INVALID', 'Dosya seçilmedi.')
    await uploadMaterial(user, id.data, String(form.get('title') ?? ''), file.name, new Uint8Array(await file.arrayBuffer()))
    return Response.json({ ok: true })
  })
