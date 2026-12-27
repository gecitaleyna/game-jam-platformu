import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { setImage } from '@/modules/event/admin'
import { AppError } from '@/server/errors'
import { assertSameOrigin, respond } from '@/server/http'
import { MAX_IMAGE_BYTES } from '@/server/image'
import { requireUser } from '@/server/session'
import { readUpload } from '@/server/upload'

const schema = z.object({ eventId: z.uuid(), slot: z.enum(['logo', 'cover']) })

export const POST = (request: Request) =>
  respond(async () => {
    assertSameOrigin(request)
    const user = await requireUser()
    const form = await readUpload(request, user.id, MAX_IMAGE_BYTES, 'Görsel 5 MB sınırını aşıyor.')
    const input = schema.safeParse({ eventId: form.get('eventId'), slot: form.get('slot') })
    const file = form.get('dosya')
    if (!input.success || !(file instanceof File)) throw new AppError('INVALID', 'Dosya seçilmedi.')
    const id = await setImage(user, input.data.eventId, input.data.slot, file.name, new Uint8Array(await file.arrayBuffer()))
    revalidatePath('/', 'layout')
    return Response.json({ id })
  })
