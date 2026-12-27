import { z } from 'zod'
import { readGameImage } from '@/modules/game/games'
import { AppError } from '@/server/errors'
import { respond } from '@/server/http'
import { currentSession } from '@/server/session'

export const GET = (_request: Request, { params }: { params: Promise<{ id: string }> }) =>
  respond(async () => {
    const id = z.uuid().safeParse((await params).id)
    if (!id.success) throw new AppError('NOT_FOUND', 'Görsel bulunamadı.')
    const { data, open } = await readGameImage(id.data, async () => (await currentSession())?.user ?? null)
    return new Response(data, { headers: { 'Content-Type': 'image/webp', 'Cache-Control': open ? 'public, max-age=300' : 'private, no-store' } })
  })
