import { z } from 'zod'
import { readTeamImage } from '@/modules/jam/teams'
import { AppError } from '@/server/errors'
import { respond } from '@/server/http'
import { requireUser } from '@/server/session'

/** Yüklenirken WebP'ye çevrildiği için içerik her zaman görseldir. */
export const GET = (_request: Request, { params }: { params: Promise<{ id: string }> }) =>
  respond(async () => {
    const id = z.uuid().safeParse((await params).id)
    const user = await requireUser()
    if (!id.success) throw new AppError('NOT_FOUND', 'Görsel bulunamadı.')
    return new Response(await readTeamImage(user, id.data), { headers: { 'Content-Type': 'image/webp', 'Cache-Control': 'private, no-store' } })
  })
