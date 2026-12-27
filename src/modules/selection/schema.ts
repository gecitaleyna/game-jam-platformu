import { z } from 'zod'

export const OUTCOME_LABEL = { MAIN: 'Asil', RESERVE: 'Yedek', REJECTED: 'Kabul edilmedi' } as const
export const INVITE_LABEL = { PENDING: 'Yanıt bekliyor', ACCEPTED: 'Onayladı', DECLINED: 'Katılmıyor', EXPIRED: 'Süresi doldu' } as const

export const reviewSchema = z
  .object({ applicationId: z.uuid(), note: z.string().trim().max(1000, 'En fazla 1000 karakter yaz.').default('') })
  .catchall(z.string())
  .transform(({ applicationId, note, ...rest }) => ({
    applicationId,
    note,
    scores: Object.fromEntries(Object.entries(rest).flatMap(([k, v]) => (k.startsWith('puan_') ? [[k.slice(5), v]] : []))) as Record<string, string>,
  }))
export const placeSchema = z.object({
  applicationId: z.uuid(),
  outcome: z.enum(['MAIN', 'RESERVE', 'REJECTED'], 'Bir liste seç.'),
  reason: z.string().trim().min(10, 'Gerekçeyi en az 10 karakterle yaz.').max(500),
})
export const eventIdSchema = z.object({ eventId: z.uuid() })
export const respondSchema = z.object({ invitationId: z.uuid(), answer: z.enum(['ACCEPT', 'DECLINE']) })
