import { z } from 'zod'
import type { FieldType } from '@/generated/prisma/enums'

export const CATEGORY_LABEL = { PROGRAMMER: 'Programcı', DESIGNER: 'Tasarımcı' } as const
export const STATUS_LABEL = { DRAFT: 'Taslak', SUBMITTED: 'Gönderildi', CORRECTION: 'Düzeltmeye açık' } as const

/** Telefonu +905xxxxxxxxx biçimine getirir; aynı numara farklı yazımlarla saklanmaz. */
const phone = z
  .string()
  .transform((v) => v.replace(/[\s()-]/g, '').replace(/^(?:\+?90|0)?(?=5\d{9}$)/, '+90'))
  .pipe(z.string().regex(/^\+905\d{9}$/, 'Cep telefonunu 05xx xxx xx xx biçiminde yaz.'))

const gpa = z
  .string()
  .trim()
  .transform((v) => v.replace(',', '.'))
  .pipe(z.string().regex(/^[0-4](\.\d{1,2})?$/, 'Ortalamayı 4’lük sistemde yaz, örneğin 3,12.'))
  .transform(Number)
  .pipe(z.number().max(4, 'Ortalama 4’ten büyük olamaz.'))

export const coreSchema = z.object({
  fullName: z.string().trim().min(3, 'Adını ve soyadını yaz.').max(100),
  studentNo: z.string().trim().regex(/^\d{8,12}$/, 'Öğrenci numaran 8-12 rakamdan oluşmalı.'),
  phone,
  departmentId: z.uuid('Bölümünü seç.'),
  classYear: z.coerce.number('Sınıfını seç.').int().min(1, 'Sınıfını seç.').max(6),
  gpa,
  category: z.enum(['PROGRAMMER', 'DESIGNER'], 'Kategorini seç.'),
  transcriptId: z.uuid('Transkriptini yükle.'),
})
export type CoreInput = z.infer<typeof coreSchema>

/** Aydınlatma bir onay değil, bilgilendirmedir; metnin gösterildiğini kanıtlamak için sürümü saklanır. */
export const noticeSchema = z.object({ aydinlatma: z.literal('1', 'Aydınlatma metnini okuduğunu işaretle.') })

type Field = { id: string; key: string; label: string; type: FieldType; required: boolean; options: string[] }

const safeUrl = z.url({ protocol: /^https$/, hostname: z.regexes.domain, error: 'https:// ile başlayan bir bağlantı yaz.' }).max(300)

/** Doğrulama şeması etkinliğin panelden ayarlanan alanlarından üretilir. */
export function answersSchema(fields: Field[]) {
  return z.object(
    Object.fromEntries(
      fields.map((f) => {
        const base =
          f.type === 'URL' ? safeUrl
          : f.type === 'SELECT' ? z.string().refine((v) => f.options.includes(v), 'Listeden bir seçenek seç.')
          : z.string().trim().max(f.type === 'TEXTAREA' ? 2000 : 200, 'Bu yanıt çok uzun.')
        return [
          `alan_${f.key}`,
          f.required
            ? z.string(`${f.label} zorunlu.`).trim().min(1, `${f.label} zorunlu.`).pipe(base)
            : z.string().trim().pipe(z.union([z.literal(''), base])).default(''),
        ]
      }),
    ),
  )
}

export const correctionSchema = z.object({
  applicationId: z.uuid(),
  reason: z.string().trim().min(10, 'Neyi düzelteceğini en az 10 karakterle anlat.').max(500),
})
export const decisionSchema = z.object({
  requestId: z.uuid(),
  decision: z.enum(['APPROVED', 'REJECTED']),
  note: z.string().trim().max(300).default(''),
})
