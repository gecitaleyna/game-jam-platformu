import { z } from 'zod'
import { checkbox, list, localDate, text, whole } from '../event/schema'

export const ATTENDANCE_LABEL = { PRESENT: 'Geldi', LATE: 'Geç geldi', EXCUSED: 'Mazeretli', ABSENT: 'Gelmedi' } as const
export const ATTENDANCE_TONE = { PRESENT: 'ok', LATE: 'warn', EXCUSED: '', ABSENT: 'bad' } as const
export const METHOD_LABEL = { QR: 'QR', MANUAL: 'Elle', SYSTEM: 'Yoklama kapanınca' } as const
export const EARNING_LABEL = { PENDING: 'Onay bekliyor', APPROVED: 'Ödeme bekliyor', PAID: 'Ödendi' } as const
export const EARNING_TONE = { PENDING: 'warn', APPROVED: '', PAID: 'ok' } as const
export const MATERIAL_LABEL = { NOTE: 'Not', FILE: 'Dosya', LINK: 'Bağlantı', VIDEO: 'Video', CODE: 'Kaynak kodu' } as const
export const TEACHING_LABEL = { INSTRUCTOR: 'Eğitmen', ASSISTANT: 'Yardımcı eğitmen' } as const

/** "1.250,50" -> 125050 kuruş */
export const kurus = (v: string) => {
  const s = v.trim().replace(/\s|₺|TL/gi, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.')
  return /^\d{1,7}(\.\d{1,2})?$/.test(s) ? Math.round(Number(s) * 100) : null
}
export const money = z.string().transform((v, ctx) => {
  const n = kurus(v)
  if (n === null) ctx.addIssue({ code: 'custom', message: 'Tutarı 250 veya 250,50 biçiminde yaz.' })
  return n ?? 0
})
export const optionalMoney = z.coerce.string().transform((v, ctx) => {
  if (!v.trim()) return null
  const n = kurus(v)
  if (n === null) ctx.addIssue({ code: 'custom', message: 'Tutarı 250 veya 250,50 biçiminde yaz.' })
  return n
})
const reason = z.string().trim().min(10, 'Gerekçeyi en az 10 karakterle yaz.').max(500, 'En fazla 500 karakter yaz.')
const teachingRole = z.enum(['INSTRUCTOR', 'ASSISTANT'], 'Bir görev seç.')

export const trainingSchema = z
  .object({
    eventId: z.uuid(),
    trainingId: z.union([z.literal(''), z.uuid()]).default(''),
    title: text(120, 'Eğitime bir başlık ver.'),
    description: text(3000, 'Eğitimi kısaca anlat.'),
    location: text(200, 'Yer yaz.'),
    startsAt: localDate,
    endsAt: localDate,
    mandatory: checkbox,
    bildir: checkbox,
    liste: list(z.object({ kisi: z.string().regex(/^(INSTRUCTOR|ASSISTANT):[0-9a-f-]{36}$/, 'Bir kişi seç.'), ucret: optionalMoney }), 12),
  })
  .superRefine((v, ctx) => {
    if (v.endsAt <= v.startsAt) ctx.addIssue({ code: 'custom', path: ['endsAt'], message: 'Bitiş, başlangıçtan sonra olmalı.' })
    const seen = new Set<string>()
    v.liste.forEach((r, i) => {
      const id = r.kisi.split(':')[1]!
      if (seen.has(id)) ctx.addIssue({ code: 'custom', path: ['liste', i, 'kisi'], message: 'Bu kişi zaten listede.' })
      seen.add(id)
    })
  })
export type TrainingInput = z.infer<typeof trainingSchema>
export const trainingStatusSchema = z.object({ trainingId: z.uuid(), status: z.enum(['PLANNED', 'CANCELLED']) })
export const trainingIdSchema = z.object({ trainingId: z.uuid() })

/** javascript: gibi adresler bağlantı olarak kaydedilemez. */
const webUrl = z.url({ protocol: /^https?$/, hostname: z.regexes.domain, error: 'https:// ile başlayan bir adres yaz.' }).max(500)
export const materialSchema = z
  .object({ trainingId: z.uuid(), kind: z.enum(['NOTE', 'LINK', 'VIDEO', 'CODE'], 'Bir tür seç.'), title: text(120, 'Başlık yaz.'), content: text(5000, 'Not metnini ya da adresi yaz.') })
  .superRefine((v, ctx) => {
    if (v.kind === 'NOTE') return
    const url = webUrl.safeParse(v.content)
    if (!url.success) ctx.addIssue({ code: 'custom', path: ['content'], message: url.error.issues[0]!.message })
  })
export const materialIdSchema = z.object({ materialId: z.uuid() })
export const questionSchema = z.object({ trainingId: z.uuid(), body: text(1000, 'Sorunu yaz.') })
export const answerSchema = z.object({ questionId: z.uuid(), body: text(2000, 'Yanıtını yaz.') })
export const questionIdSchema = z.object({ questionId: z.uuid() })
export const ratingSchema = z.object({ trainingId: z.uuid(), score: z.coerce.number('Bir puan seç.').int().min(1, 'Bir puan seç.').max(5), comment: z.string().trim().max(500, 'En fazla 500 karakter yaz.').default('') })

export const attendanceSchema = z
  .object({ trainingId: z.uuid(), reason: z.string().trim().max(300, 'En fazla 300 karakter yaz.').default('') })
  .catchall(z.string())
  .transform(({ trainingId, reason, ...rest }, ctx) => {
    const entries = z
      .array(z.tuple([z.uuid(), z.enum(['PRESENT', 'LATE', 'EXCUSED', 'ABSENT'])]))
      .safeParse(Object.entries(rest).flatMap(([k, v]) => (k.startsWith('durum_') ? [[k.slice(6), v]] : [])))
    if (!entries.success) {
      ctx.addIssue({ code: 'custom', message: 'Yoklama okunamadı.' })
      return z.NEVER
    }
    return { trainingId, reason, entries: entries.data }
  })
export const openCodeSchema = z.object({ trainingId: z.uuid(), minutes: whole(1, 120) })
export const checkInSchema = z.object({ codeId: z.uuid(), kod: z.string().max(64) })
export const rulesSchema = z.object({ eventId: z.uuid(), attendanceThreshold: whole(0, 100), lateAfterMinutes: whole(0, 240), lateCredit: whole(0, 100), excusedIgnored: checkbox })

export const memberSchema = z.object({ eventId: z.uuid(), name: text(120, 'Ad soyad yaz.'), email: z.string().trim().toLowerCase().pipe(z.email('Geçerli bir e-posta yaz.').max(200)), role: z.enum(['INSTRUCTOR', 'ASSISTANT', 'JUDGE'], 'Bir görev seç.') })
export const memberIdSchema = z.object({ assignmentId: z.uuid() })

export const ratesSchema = z
  .object({ eventId: z.uuid(), INSTRUCTOR: optionalMoney.default(null), ASSISTANT: optionalMoney.default(null), liste: list(z.object({ kisi: z.string().regex(/^(INSTRUCTOR|ASSISTANT):[0-9a-f-]{36}$/, 'Bir kişi seç.'), ucret: money }), 100) })
  .superRefine((v, ctx) => {
    const seen = new Set<string>()
    v.liste.forEach((r, i) => {
      if (seen.has(r.kisi)) ctx.addIssue({ code: 'custom', path: ['liste', i, 'kisi'], message: 'Bu kişi zaten listede.' })
      seen.add(r.kisi)
    })
  })
const minutes = whole(1, 1440)
export const reportSchema = z.object({ staffId: z.uuid(), minutes })
export const approveSchema = z.object({ earningId: z.uuid(), minutes: whole(0, 1440) })
export const correctSchema = z.object({ earningId: z.uuid(), minutes: whole(0, 1440), hourly: money, reason })
export const paySchema = z.object({ earningId: z.uuid(), paidAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Ödeme tarihini seç.').transform((v) => new Date(`${v}T12:00:00+03:00`)).refine((d) => d.getTime() < Date.now() + 86_400_000, 'Ödeme tarihi gelecekte olamaz.'), note: z.string().trim().max(300).default('') })
export const undoPaySchema = z.object({ earningId: z.uuid(), reason })
