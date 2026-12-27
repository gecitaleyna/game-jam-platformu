import { env } from './env'
import { AppError, toPublicError } from './errors'

/** Route Handler'larda Server Action'ların yerleşik koruması yoktur; Origin burada denetlenir (CSRF). */
export function assertSameOrigin(request: Request) {
  if (request.headers.get('origin') !== new URL(env().APP_URL).origin) throw new AppError('FORBIDDEN', 'Bu istek kabul edilmedi.')
}

export async function respond(run: () => Promise<Response>) {
  try {
    return await run()
  } catch (e) {
    const { message, status } = toPublicError(e)
    return Response.json({ message }, { status })
  }
}

/** Bozuk gövde sunucu hatası değil, geçersiz istektir. */
export const readForm = (request: Request) =>
  request.formData().catch(() => {
    throw new AppError('INVALID', 'Gönderilen form okunamadı. Sayfayı yenileyip yeniden dene.')
  })
