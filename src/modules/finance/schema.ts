import { z } from 'zod'
import { money, optionalMoney } from '../camp/schema'
import { checkbox, list, text } from '../event/schema'

export const BUDGET_LABEL = { INCOME: 'Gelir', EXPENSE: 'Gider' } as const
export const SUPPORT_LABEL = { CASH: 'Nakdî', IN_KIND: 'Ayni' } as const

const id = z.uuid().optional()
const maybeId = z.union([z.literal(''), z.uuid()]).default('')
/** Yalnızca gün seçilir; saat dilimi kaymasın diye öğlen kabul edilir. */
export const dateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Tarih seç.').transform((v) => new Date(`${v}T12:00:00+03:00`)).refine((d) => !Number.isNaN(+d) && d.getUTCFullYear() >= 2020 && d.getUTCFullYear() <= 2100, 'Tarih seç.')
/** Listede aynı ad iki kez geçerse veritabanı hatası yerine satırı gösterir. */
export const uniqueNames = <T extends { name: string }>(rows: T[], ctx: z.RefinementCtx, key: (r: T) => string = () => '') => {
  const seen = new Set<string>()
  rows.forEach((r, i) => {
    const k = `${key(r)}|${r.name.toLocaleLowerCase('tr')}`
    if (seen.has(k)) ctx.addIssue({ code: 'custom', path: [i, 'name'], message: 'Bu ad listede zaten var.' })
    seen.add(k)
  })
}

export const tiersSchema = z.object({ eventId: z.uuid(), liste: list(z.object({ id, name: text(40, 'Kategori adını yaz.') }), 8).superRefine((v, ctx) => uniqueNames(v, ctx)) })
export const sponsorSchema = z.object({
  eventId: z.uuid(), sponsorId: maybeId,
  name: text(80, 'Sponsorun adını yaz.'),
  tierId: z.uuid('Bir kategori seç.'),
  url: z.union([z.literal(''), z.url({ protocol: /^https?$/, hostname: z.regexes.domain, error: 'https:// ile başlayan bir adres yaz.' }).max(300)]).default(''),
  visible: checkbox,
})
export const sponsorIdSchema = z.object({ sponsorId: z.uuid() })
export const supportSchema = z
  .object({ sponsorId: z.uuid(), kind: z.enum(['CASH', 'IN_KIND'], 'Bir tür seç.'), description: text(200, 'Desteği kısaca yaz.'), amount: optionalMoney.default(null), received: checkbox })
  .superRefine((v, ctx) => {
    if (v.kind === 'CASH' && !v.amount) ctx.addIssue({ code: 'custom', path: ['amount'], message: 'Nakdî destekte tutar yaz.' })
    if (v.amount === 0) ctx.addIssue({ code: 'custom', path: ['amount'], message: 'Sıfırdan büyük olmalı.' })
  })
export const supportIdSchema = z.object({ supportId: z.uuid() })
export const receiveSchema = z.object({ supportId: z.uuid(), on: z.enum(['0', '1']).transform((v) => v === '1') })

export const categoriesSchema = z.object({
  eventId: z.uuid(),
  liste: list(z.object({ id, kind: z.enum(['INCOME', 'EXPENSE'], 'Tür seç.'), name: text(60, 'Kategori adını yaz.'), planned: optionalMoney }), 40).superRefine((v, ctx) => uniqueNames(v, ctx, (r) => r.kind)),
})
export const entrySchema = z.object({ eventId: z.uuid(), entryId: maybeId, categoryId: z.uuid('Bir kategori seç.'), description: text(200, 'Açıklama yaz.'), amount: money.refine((n) => n > 0, 'Sıfırdan büyük olmalı.'), date: dateOnly })
export const entryIdSchema = z.object({ entryId: z.uuid() })
