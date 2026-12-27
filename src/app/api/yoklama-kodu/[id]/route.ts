import { encode } from 'uqr'
import { z } from 'zod'
import { currentCode, STEP_SECONDS } from '@/modules/camp/attendance'
import { AppError } from '@/server/errors'
import { respond } from '@/server/http'
import { requireUser } from '@/server/session'

/** Yoklama ekranının QR'ı. Kareler tek bir SVG yolu olarak gider; HTML üretilmez. */
export const GET = (_request: Request, { params }: { params: Promise<{ id: string }> }) =>
  respond(async () => {
    const id = z.uuid().safeParse((await params).id)
    const user = await requireUser()
    if (!id.success) throw new AppError('NOT_FOUND', 'Eğitim bulunamadı.')
    const code = await currentCode(user, id.data)
    if (!code.open) return Response.json(code, { headers: { 'Cache-Control': 'no-store' } })
    const { data, size } = encode(code.url, { ecc: 'M', border: 2 })
    const path = data.flatMap((row, y) => row.flatMap((on, x) => (on ? [`M${x} ${y}h1v1h-1z`] : []))).join('')
    return Response.json({ open: true, count: code.count, size, path, step: STEP_SECONDS, secondsLeft: Math.max(0, Math.round((+code.expiresAt - Date.now()) / 1000)) }, { headers: { 'Cache-Control': 'no-store' } })
  })
