import { z } from 'zod'
import { readPostFile } from '@/modules/social/posts'
import { AppError } from '@/server/errors'
import { respond } from '@/server/http'
import { currentSession } from '@/server/session'
import { fileBody } from '@/server/upload'

const MAX_RANGE = 3 * 1024 * 1024

/** Videoda ileri sarma için istenen parça gönderilir; Safari bunsuz video oynatmaz. */
function part(range: string | null, size: number) {
  const m = /^bytes=(\d*)-(\d*)$/.exec(range ?? '')
  if (!m || (!m[1] && !m[2])) return null
  const from = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]))
  // Tarayıcı kalanı kendisi ister; tek yanıt böylece küçük kalır.
  const to = Math.min(m[1] && m[2] ? Number(m[2]) : size - 1, size - 1, from + MAX_RANGE - 1)
  return from <= to && from < size ? { from, to } : null
}

export const GET = (request: Request, { params }: { params: Promise<{ id: string }> }) =>
  respond(async () => {
    const id = z.uuid().safeParse((await params).id)
    if (!id.success) throw new AppError('NOT_FOUND', 'Dosya bulunamadı.')
    const { read, size, mime, open } = await readPostFile(id.data, async () => (await currentSession())?.user ?? null)
    const headers: Record<string, string> = { 'Content-Type': mime, 'Cache-Control': open ? 'public, max-age=300, s-maxage=300' : 'private, max-age=60', 'X-Content-Type-Options': 'nosniff', 'Content-Disposition': 'inline' }
    if (!mime.startsWith('video/')) return new Response(await read(), { headers })
    headers['Accept-Ranges'] = 'bytes'
    const p = part(request.headers.get('range'), size)
    if (!p) return new Response(fileBody(await read()), { headers })
    return new Response(await read(p), { status: 206, headers: { ...headers, 'Content-Range': `bytes ${p.from}-${p.to}/${size}` } })
  })
