import { z } from 'zod'
import { readFileFor } from '@/modules/application/service'
import { AppError } from '@/server/errors'
import { respond } from '@/server/http'
import { requireUser } from '@/server/session'
import { fileBody } from '@/server/upload'

export const GET = (_request: Request, { params }: { params: Promise<{ id: string }> }) =>
  respond(async () => {
    const id = z.uuid().safeParse((await params).id)
    const user = await requireUser()
    if (!id.success) throw new AppError('NOT_FOUND', 'Dosya bulunamadı.')
    const file = await readFileFor(user, id.data)
    return new Response(fileBody(file.data), {
      headers: {
        'Content-Type': file.mime,
        // Kullanıcı dosyası sitenin kökeninde açılmaz, indirilir.
        'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(file.name)}`,
        'Cache-Control': 'private, no-store',
      },
    })
  })
