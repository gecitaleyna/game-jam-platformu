import type { ZodError } from 'zod'

export type ErrorCode = 'UNAUTHENTICATED' | 'FORBIDDEN' | 'NOT_FOUND' | 'CONFLICT' | 'INVALID' | 'RATE_LIMITED' | 'UNAVAILABLE'

const STATUS: Record<ErrorCode, number> = {
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  INVALID: 422,
  RATE_LIMITED: 429,
  UNAVAILABLE: 503,
}

/** Mesajı kullanıcıya gösterilebilecek, beklenen hata. Diğer her hata genel bir mesaja çevrilir. */
export class AppError extends Error {
  readonly status: number
  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly fields?: Record<string, string>,
  ) {
    super(message)
    this.status = STATUS[code]
  }
}

export function invalidFrom(error: ZodError) {
  const fields: Record<string, string> = {}
  for (const issue of error.issues) fields[issue.path.join('.')] ??= issue.message
  return new AppError('INVALID', 'İşaretli alanları düzelt.', fields)
}

/** Boş veritabanı bağlantısı bulunamadı ya da işlem süresi doldu; hiçbir şey yazılmadı, yeniden denenebilir. */
const isBusy = (e: unknown) => e instanceof Error && 'code' in e && (e.code === 'P2028' || e.code === 'P2024')

export function toPublicError(e: unknown) {
  if (e instanceof AppError) return { message: e.message, status: e.status, fields: e.fields }
  if (isBusy(e)) return { message: 'Şu an çok yoğunuz, işlemin kaydedilmedi. Birkaç saniye sonra yeniden dene.', status: 503, fields: undefined }
  // Ayrıntı yalnızca sunucu günlüğünde kalır.
  console.error('[beklenmeyen hata]', e instanceof Error ? `${e.name}: ${e.message}\n${e.stack}` : e)
  return { message: 'Beklenmeyen bir hata oluştu. Biraz sonra yeniden dene.', status: 500, fields: undefined }
}
