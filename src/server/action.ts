import 'server-only'
import type { z } from 'zod'
import { invalidFrom, toPublicError } from './errors'

export type FormState = {
  ok?: boolean
  message?: string
  fields?: Record<string, string>
  /** Hata sonrası formun yeniden doldurulması için. Parola alanları geri dönmez. */
  values?: Record<string, string>
}

const NEXT_SIGNALS = /^NEXT_(REDIRECT|HTTP_ERROR_FALLBACK|NOT_FOUND)/

/**
 * Bütün Server Action'ların ortak girişi: doğrulama, hata çevirisi ve değerlerin korunması.
 * CSRF: Next.js, Server Action isteklerinde Origin ile Host'u karşılaştırır; çerez de SameSite=Lax'tır.
 */
export function formAction<S extends z.ZodType>(schema: S, run: (input: z.infer<S>) => Promise<FormState | void>) {
  return async (_previous: FormState, form: FormData): Promise<FormState> => {
    const raw: Record<string, string> = {}
    for (const [k, v] of form) if (typeof v === 'string' && !k.startsWith('$')) raw[k] = v
    const values = Object.fromEntries(Object.entries(raw).filter(([k]) => !/parola|password|token/i.test(k)))
    try {
      const parsed = schema.safeParse(raw)
      if (!parsed.success) throw invalidFrom(parsed.error)
      return { ok: true, ...(await run(parsed.data)) }
    } catch (e) {
      if (NEXT_SIGNALS.test((e as { digest?: string })?.digest ?? '')) throw e
      const { message, fields } = toPublicError(e)
      return { ok: false, message, fields, values }
    }
  }
}
