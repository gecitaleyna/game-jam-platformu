import { AppError } from '@/server/errors'
import { assertSameOrigin, respond } from '@/server/http'
import { rateLimit } from '@/server/rate-limit'
import { requireUser } from '@/server/session'
import { PART_BYTES, partSchema, putPart } from '@/server/upload'

/** Büyük dosyanın tek parçası; dosya ancak asıl form gelince denetlenip kaydedilir. */
export const POST = (request: Request) =>
  respond(async () => {
    assertSameOrigin(request)
    const user = await requireUser()
    const input = partSchema.safeParse(Object.fromEntries(new URL(request.url).searchParams))
    const length = Number(request.headers.get('content-length'))
    if (!input.success || !length || length > PART_BYTES) throw new AppError('INVALID', 'Dosya parçası geçersiz.')
    await rateLimit(`parca:${user.id}`, 240, 3600)
    await putPart(user.id, input.data.yukleme, input.data.sira, new Uint8Array(await request.arrayBuffer()))
    return Response.json({ ok: true })
  })
