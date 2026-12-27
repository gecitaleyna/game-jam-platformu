import { z } from 'zod'
import { readGameFile } from '@/modules/game/games'
import { AppError } from '@/server/errors'
import { respond } from '@/server/http'
import { currentSession } from '@/server/session'
import { fileBody } from '@/server/upload'

export const GET = (_request: Request, { params }: { params: Promise<{ id: string }> }) =>
  respond(async () => {
    const id = z.uuid().safeParse((await params).id)
    if (!id.success) throw new AppError('NOT_FOUND', 'Dosya bulunamadı.')
    const { data, name } = await readGameFile(id.data, (await currentSession())?.user ?? null)
    return new Response(fileBody(data), { headers: { 'Content-Type': 'application/zip', 'Content-Disposition': `attachment; filename="${name}"`, 'Cache-Control': 'private, no-store' } })
  })
