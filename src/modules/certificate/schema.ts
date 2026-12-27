import { z } from 'zod'
import { checkbox, list, text } from '../event/schema'
import { KINDS, VARS } from './defaults'

const kind = z.enum(KINDS)
const reason = (min: number) => z.string().trim().min(min, `Gerekçeyi en az ${min} karakterle yaz.`).max(300, 'En fazla 300 karakter yaz.')

export const templateSchema = z
  .object({ eventId: z.uuid(), kind, title: text(60, 'Başlık yaz.'), body: text(420, 'Metni yaz.'), enabled: checkbox, needsAttend: checkbox, needsGame: checkbox, needsWork: checkbox })
  .superRefine((v, ctx) => {
    for (const field of ['title', 'body'] as const) {
      const used = [...v[field].matchAll(/\{([^{}\s]+)\}/g)].map((m) => m[1]!)
      const wrong = [...new Set(used.filter((u) => !(u in VARS[v.kind])))]
      if (wrong.length) ctx.addIssue({ code: 'custom', path: [field], message: `Bu belgede kullanılamayan alan: ${wrong.map((w) => `{${w}}`).join(', ')}` })
      if (v.kind === 'PARTICIPANT' && !v.needsGame && used.some((u) => u === 'takim' || u === 'oyun')) ctx.addIssue({ code: 'custom', path: [field], message: 'Takım ve oyun adı, yalnızca oyun teslimi koşulu açıkken kullanılabilir.' })
      if (v.kind === 'PARTICIPANT' && !v.needsAttend && used.includes('oran')) ctx.addIssue({ code: 'custom', path: [field], message: 'Devam oranı, yalnızca devam koşulu açıkken kullanılabilir.' })
    }
  })
export const templateIdSchema = z.object({ eventId: z.uuid(), kind })
export const signersSchema = z.object({ eventId: z.uuid(), certificatesAuto: checkbox, liste: list(z.object({ name: text(60, 'Adı yaz.'), title: text(60, 'Görevi yaz.') }), 3) })
export const eventIdSchema = z.object({ eventId: z.uuid() })
export const grantSchema = z.object({ eventId: z.uuid(), userId: z.uuid(), kind, awardId: z.union([z.literal(''), z.uuid()]).default(''), reason: z.string().trim().max(300).default('') })
export const revokeSchema = z.object({ certificateId: z.uuid(), reason: reason(5) })

/** Elle yazarken karışan harfler düzeltilir: O sıfır, I ve L bir sayılır. */
export const cleanNumber = (v: string) => {
  const s = v.toUpperCase().replace(/[^0-9A-Z]/g, '').replace(/^GJ/, '').replace(/O/g, '0').replace(/[IL]/g, '1')
  return /^\d{2}[0-9A-HJKMNP-TV-Z]{10}$/.test(s) ? `GJ${s.slice(0, 2)}-${s.slice(2, 7)}-${s.slice(7)}` : null
}
