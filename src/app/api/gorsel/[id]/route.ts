import { z } from 'zod'
import { readEventImage } from '@/modules/event/admin'
import { AppError } from '@/server/errors'
import { respond } from '@/server/http'
import { currentSession } from '@/server/session'

export const GET = (_request: Request, { params }: { params: Promise<{ id: string }> }) =>
  respond(async () => {
    const id = z.uuid().safeParse((await params).id)
    if (!id.success) throw new AppError('NOT_FOUND', 'Görsel bulunamadı.')
    const image = await readEventImage(id.data, async () => (await currentSession())?.user.roles ?? [])
    // Yeni görsel yeni kimlik alır; bu adresin içeriği hiç değişmez.
    return new Response(image.data, { headers: { 'Content-Type': image.mime, 'Cache-Control': image.open ? 'public, max-age=31536000, s-maxage=86400, immutable' : 'private, no-store' } })
  })
