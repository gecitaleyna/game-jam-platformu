import { revalidatePath } from 'next/cache'
import { createPost } from '@/modules/social/posts'
import { MAX_PHOTOS, postSchema } from '@/modules/social/schema'
import { AppError, invalidFrom } from '@/server/errors'
import { assertSameOrigin, respond } from '@/server/http'
import { requireUser } from '@/server/session'
import { readUpload } from '@/server/upload'

const MAX_BODY = 32 * 1024 * 1024

export const POST = (request: Request) =>
  respond(async () => {
    assertSameOrigin(request)
    const user = await requireUser()
    const form = await readUpload(request, user.id, MAX_BODY, 'Dosyaların toplamı 30 MB sınırını aşıyor.')
    const text = Object.fromEntries([...form].filter((e): e is [string, string] => typeof e[1] === 'string'))
    const input = postSchema.safeParse(text)
    if (!input.success) throw new AppError('INVALID', Object.values(invalidFrom(input.error).fields!)[0]!)
    const files = form.getAll('dosya').filter((f): f is File => f instanceof File && f.size > 0)
    if (files.length > MAX_PHOTOS) throw new AppError('INVALID', `Bir paylaşımda en fazla ${MAX_PHOTOS} dosya olabilir.`)
    const { waiting } = await createPost(user, input.data, await Promise.all(files.map(async (f) => ({ name: f.name, data: new Uint8Array(await f.arrayBuffer()) }))))
    revalidatePath('/', 'layout')
    return Response.json({ message: waiting ? 'Paylaşıldı. Etkinliktekiler şimdi görüyor, organizatör onaylayınca herkese açılacak.' : 'Paylaşıldı.' })
  })
