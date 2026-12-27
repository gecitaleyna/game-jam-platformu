import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { setSponsorLogo } from '@/modules/finance/sponsors'
import { AppError } from '@/server/errors'
import { assertSameOrigin, respond } from '@/server/http'
import { MAX_IMAGE_BYTES } from '@/server/image'
import { rateLimit } from '@/server/rate-limit'
import { requireUser } from '@/server/session'
import { readUpload } from '@/server/upload'

export const POST = (request: Request) =>
  respond(async () => {
    assertSameOrigin(request)
    const user = await requireUser()
    await rateLimit(`gorsel:${user.id}`, 40, 3600)
    const form = await readUpload(request, user.id, MAX_IMAGE_BYTES, 'Görsel 5 MB sınırını aşıyor.')
    const id = z.uuid().safeParse(form.get('sponsorId'))
    const file = form.get('dosya')
    if (!id.success || !(file instanceof File)) throw new AppError('INVALID', 'Dosya seçilmedi.')
    const fileId = await setSponsorLogo(user, id.data, file.name, new Uint8Array(await file.arrayBuffer()))
    revalidatePath('/', 'layout')
    return Response.json({ id: fileId })
  })
