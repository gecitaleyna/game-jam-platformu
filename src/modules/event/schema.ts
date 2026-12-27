import { z } from 'zod'
import { FONTS, HEROES, SECTIONS } from './theme'

export const text = (max: number, message: string) => z.string().trim().min(1, message).max(max, `En fazla ${max} karakter yaz.`)
export const whole = (min: number, max: number) => z.coerce.number('Bir sayı yaz.').int('Tam sayı yaz.').min(min, `En az ${min} olmalı.`).max(max, `En fazla ${max} olabilir.`)

/** datetime-local alanı saat dilimi taşımaz; Türkiye 2016'dan beri sabit UTC+3 kullanır. */
export const localDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, 'Tarih ve saat seç.')
  .transform((v) => new Date(`${v}:00+03:00`))
  .refine((d) => !Number.isNaN(d.getTime()), 'Tarih ve saat seç.')

export const checkbox = z.literal('1').optional().transform(Boolean)

export const DATE_FIELDS = [
  ['applicationOpens', 'Başvuru başlangıcı'], ['applicationCloses', 'Son başvuru'], ['campStarts', 'Kamp başlangıcı'], ['campEnds', 'Kamp bitişi'],
  ['jamStarts', 'Jam başlangıcı'], ['jamEnds', 'Jam bitişi'], ['resultsAt', 'Sonuç açıklama'],
] as const

export const createSchema = z.object({
  name: text(100, 'Etkinliğe bir ad ver.'),
  year: whole(2020, 2100),
  sourceId: z.union([z.literal(''), z.uuid()]).default(''),
})

export const generalSchema = z
  .object({
    eventId: z.uuid(),
    name: text(100, 'Etkinliğe bir ad ver.'),
    year: whole(2020, 2100),
    slug: z.string().trim().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Yalnızca küçük harf, rakam ve tire kullan.').max(80),
    summary: text(200, 'Kısa bir özet yaz.'),
    description: text(3000, 'Açıklama yaz.'),
    location: text(200, 'Yer yaz.'),
    contactEmail: z.email('Geçerli bir e-posta yaz.').max(200),
    rules: z.string().max(5000).transform((v) => v.split('\n').map((l) => l.trim()).filter(Boolean)),
    listed: checkbox,
    programmerQuota: whole(0, 500),
    designerQuota: whole(0, 500),
    correctionLimit: whole(0, 5),
    transcriptKeepMonths: whole(1, 60),
    personalKeepMonths: whole(1, 120),
    applicationOpens: localDate, applicationCloses: localDate, campStarts: localDate, campEnds: localDate, jamStarts: localDate, jamEnds: localDate, resultsAt: localDate,
  })
  .superRefine((v, ctx) => {
    if (v.personalKeepMonths < v.transcriptKeepMonths) ctx.addIssue({ code: 'custom', path: ['personalKeepMonths'], message: 'Transkript süresinden kısa olamaz.' })
    // Sıra veritabanında da CHECK kısıtıyla korunur; burada hangi alanın yanlış olduğu söylenir.
    DATE_FIELDS.forEach(([key], i) => {
      const previous = DATE_FIELDS[i - 1]
      if (!previous) return
      const strict = ['applicationCloses', 'campEnds', 'jamEnds'].includes(key)
      if (strict ? v[key] <= v[previous[0]] : v[key] < v[previous[0]]) ctx.addIssue({ code: 'custom', path: [key], message: `“${previous[1]}” tarihinden sonra olmalı.` })
    })
  })
export type GeneralInput = z.infer<typeof generalSchema>

const color = z.string().regex(/^#[0-9a-f]{6}$/i, 'Geçerli bir renk seç.')
export const themeFormSchema = z.object({
  eventId: z.uuid(),
  accent: color,
  accentDark: color,
  hero: z.enum(HEROES),
  font: z.enum(FONTS),
  sections: z.string().transform((v) => v.split(',')).pipe(z.array(z.enum(SECTIONS)).min(1, 'En az bir bölüm seç.')),
})

/** Liste düzenleyicisi satırları tek bir gizli alanda JSON olarak gönderir. */
export const list = <T extends z.ZodType>(row: T, max: number) =>
  z
    .string()
    .max(100_000)
    .transform((v, ctx) => {
      try {
        return JSON.parse(v) as unknown
      } catch {
        ctx.addIssue({ code: 'custom', message: 'Liste okunamadı.' })
        return z.NEVER
      }
    })
    .pipe(z.array(row).max(max, `En fazla ${max} satır eklenebilir.`))

const id = z.uuid().optional()
export const faqSchema = z.object({
  eventId: z.uuid(),
  liste: list(z.object({ question: text(200, 'Soruyu yaz.'), answer: text(2000, 'Yanıtı yaz.') }), 40),
})

export const fieldsSchema = z.object({
  eventId: z.uuid(),
  liste: list(
    z
      .object({
        id,
        label: text(120, 'Soruyu yaz.'),
        help: z.string().trim().max(200).default(''),
        type: z.enum(['TEXT', 'TEXTAREA', 'URL', 'SELECT']),
        required: z.boolean().default(false),
        options: z.string().default('').transform((v) => [...new Set(v.split('\n').map((o) => o.trim()).filter(Boolean))]),
      })
      .refine((f) => f.type !== 'SELECT' || f.options.length >= 2, { path: ['options'], message: 'En az iki seçenek yaz.' }),
    30,
  ),
})
export type FieldRow = z.infer<typeof fieldsSchema>['liste'][number]

export const selectionSettingsSchema = z.object({
  eventId: z.uuid(),
  priorityClasses: z.string().default('').transform((v) => v.split(',').filter(Boolean).map(Number)).pipe(z.array(z.number().int().min(1).max(6))),
  classBonus: whole(0, 100),
  rejectedBonus: whole(0, 100),
  reserveQuota: whole(0, 500),
  confirmHours: whole(1, 720),
  autoInvite: checkbox,
  liste: list(z.object({ id, label: text(80, 'Ölçüt adını yaz.'), help: z.string().trim().max(200).default(''), weight: whole(1, 100) }), 12)
    .refine((v) => v.length > 0, 'En az bir ölçüt ekle.')
    .refine((v) => v.reduce((n, c) => n + c.weight, 0) === 100, 'Ağırlıkların toplamı 100 olmalı.'),
})

const blank = (v: unknown) => (v === '' ? undefined : v)
/** Arşiv araması; geçersiz değer hata yerine yok sayılır. */
export const archiveFilterSchema = z.object({
  q: z.preprocess(blank, z.string().trim().min(1).max(60).optional()).catch(undefined),
  yil: z.preprocess(blank, z.coerce.number().int().min(2000).max(2100).optional()).catch(undefined),
  durum: z.preprocess(blank, z.enum(['arsiv', 'suren']).optional()).catch(undefined),
})
export type ArchiveFilter = z.infer<typeof archiveFilterSchema>
