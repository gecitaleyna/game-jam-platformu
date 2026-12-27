import { z } from 'zod'
import { list, localDate, text, whole } from '../event/schema'

const id = z.uuid().optional()
const optionalDate = z.union([z.literal('').transform(() => null), localDate]).default(null)
const reason = z.string().trim().min(5, 'Kısa bir gerekçe yaz.').max(300, 'En fazla 300 karakter yaz.')

export const juryCriteriaSchema = z.object({
  eventId: z.uuid(),
  liste: list(
    z
      .object({ id, label: text(80, 'Ölçüt adını yaz.'), help: z.string().trim().max(200).default(''), min: whole(0, 99), max: whole(1, 100), weight: whole(1, 100) })
      .refine((c) => c.max > c.min, { path: ['max'], message: 'En düşük puandan büyük olmalı.' })
      .refine((c) => c.max - c.min <= 20, { path: ['max'], message: 'Aralık en fazla 20 basamak olabilir.' }),
    12,
  )
    .refine((v) => v.length > 0, 'En az bir ölçüt ekle.')
    .refine((v) => v.reduce((n, c) => n + c.weight, 0) === 100, 'Ağırlıkların toplamı 100 olmalı.'),
})

const choice = z.union([z.literal(''), z.uuid()]).default('')
export const awardsSchema = z.object({
  eventId: z.uuid(),
  liste: list(
    z
      .object({ id, name: text(80, 'Ödülün adını yaz.'), kind: z.enum(['RANK', 'CRITERION', 'PUBLIC', 'MANUAL']), place: z.union([z.literal(''), whole(1, 50)]).default(''), criterionId: choice, gameId: choice })
      .refine((a) => a.kind !== 'RANK' || a.place !== '', { path: ['place'], message: 'Kaçıncı olduğunu yaz.' })
      .refine((a) => a.kind !== 'CRITERION' || a.criterionId, { path: ['criterionId'], message: 'Ölçüt seç.' }),
    20,
  ),
})

export const votingSchema = z
  .object({ eventId: z.uuid(), tieRule: z.enum(['CRITERIA', 'VOTES', 'SHARED'], 'Bir kural seç.'), voteOpens: optionalDate, voteCloses: optionalDate })
  .superRefine((v, ctx) => {
    if (!v.voteOpens !== !v.voteCloses) ctx.addIssue({ code: 'custom', path: [v.voteOpens ? 'voteCloses' : 'voteOpens'], message: 'İki tarihi de seç ya da ikisini de boş bırak.' })
    else if (v.voteOpens && v.voteCloses! <= v.voteOpens) ctx.addIssue({ code: 'custom', path: ['voteCloses'], message: 'Başlangıçtan sonra olmalı.' })
    if (v.tieRule === 'VOTES' && !v.voteOpens) ctx.addIssue({ code: 'custom', path: ['tieRule'], message: 'Bu kural için halk oylaması açık olmalı.' })
  })

/** Puan alanları puan_<ölçüt>; aralığı servis ve veritabanı denetler. */
export const reviewSchema = z
  .object({ gameId: z.uuid(), islem: z.enum(['taslak', 'onayla']), feedback: z.string().trim().max(4000, 'En fazla 4000 karakter yaz.').default('') })
  .catchall(z.string())
  .transform(({ gameId, islem, feedback, ...rest }) => ({
    gameId, feedback, submit: islem === 'onayla',
    scores: Object.entries(rest).flatMap(([name, v]) => {
      const m = /^puan_([0-9a-f-]{36})$/.exec(name)
      return m && /^\d{1,3}$/.test(v as string) ? [{ criterionId: m[1]!, value: Number(v) }] : []
    }),
  }))

export const eventIdSchema = z.object({ eventId: z.uuid() })
export const voteSchema = z.object({ gameId: z.uuid() })
export const voidVotesSchema = z.object({ gameId: z.uuid(), ipHash: z.string().regex(/^[0-9a-f]{16}$/), reason })
export const finalizeSchema = z.object({ eventId: z.uuid(), note: z.string().trim().max(300, 'En fazla 300 karakter yaz.').default('') })
