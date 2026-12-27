import { z } from 'zod'
import { getWall } from '@/modules/social/moderation'
import { AppError } from '@/server/errors'
import { respond } from '@/server/http'
import { requireUser } from '@/server/session'

export const GET = (_request: Request, { params }: { params: Promise<{ eventId: string }> }) =>
  respond(async () => {
    const id = z.uuid().safeParse((await params).eventId)
    if (!id.success) throw new AppError('NOT_FOUND', 'Etkinlik bulunamadı.')
    return Response.json(await getWall(await requireUser(), id.data), { headers: { 'Cache-Control': 'no-store' } })
  })
