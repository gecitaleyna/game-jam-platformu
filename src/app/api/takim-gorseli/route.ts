import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { setTeamLogo } from '@/modules/jam/teams'
import { setDevlogImage } from '@/modules/jam/workspace'
import { AppError } from '@/server/errors'
import { assertSameOrigin, respond } from '@/server/http'
import { MAX_IMAGE_BYTES } from '@/server/image'
import { rateLimit } from '@/server/rate-limit'
import { requireUser } from '@/server/session'
import { readUpload } from '@/server/upload'

const schema = z.object({ hedef: z.enum(['logo', 'devlog']), id: z.uuid() })

export const POST = (request: Request) =>
  respond(async () => {
    assertSameOrigin(request)
    const user = await requireUser()
    await rateLimit(`gorsel:${user.id}`, 40, 3600)
    const form = await readUpload(request, user.id, MAX_IMAGE_BYTES, 'Görsel 5 MB sınırını aşıyor.')
    const input = schema.safeParse({ hedef: form.get('hedef'), id: form.get('id') })
    const file = form.get('dosya')
    if (!input.success || !(file instanceof File)) throw new AppError('INVALID', 'Dosya seçilmedi.')
    await (input.data.hedef === 'logo' ? setTeamLogo : setDevlogImage)(user, input.data.id, file.name, new Uint8Array(await file.arrayBuffer()))
    revalidatePath('/panel', 'layout')
    return Response.json({ ok: true })
  })
