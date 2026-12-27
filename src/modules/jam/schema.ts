import { z } from 'zod'
import { checkbox, list, localDate, text, whole } from '../event/schema'

export const CATEGORY_SHORT = { PROGRAMMER: 'Programcı', DESIGNER: 'Tasarımcı' } as const
export const INPUT_KIND_LABEL = { WORD: 'Kavram', COLOR: 'Renk', SENTENCE: 'Cümle' } as const
export const METHOD_LABEL = { BALANCED: 'Dengeli', RANDOM: 'Rastgele' } as const
export const TASK_LABEL = { TODO: 'Yapılacak', DOING: 'Yapılıyor', DONE: 'Bitti' } as const
export const SUPPORT_LABEL = { OPEN: 'Bekliyor', CLAIMED: 'İlgileniliyor', RESOLVED: 'Çözüldü' } as const
export const SUPPORT_TONE = { OPEN: 'warn', CLAIMED: '', RESOLVED: 'ok' } as const
export const INPUT_LIMIT = { WORD: 40, COLOR: 7, SENTENCE: 200 } as const

const reason = z.string().trim().min(5, 'Kısa bir gerekçe yaz.').max(300, 'En fazla 300 karakter yaz.')
const optionalId = z.union([z.literal(''), z.uuid()]).default('')

export const eventIdSchema = z.object({ eventId: z.uuid() })

export const inputTypesSchema = z.object({
  eventId: z.uuid(),
  inputsDue: z.union([z.literal('').transform(() => null), localDate]),
  liste: list(z.object({ id: z.uuid().optional(), kind: z.enum(['WORD', 'COLOR', 'SENTENCE']), label: text(60, 'Bir ad yaz.'), count: whole(1, 10) }), 10),
})

/** Alan adı girdi_<tür>_<sıra>. Boş bırakılan alan silinir; içerik türüne göre serviste denetlenir. */
export const myInputsSchema = z
  .object({ eventId: z.uuid() })
  .catchall(z.string())
  .transform(({ eventId, ...rest }) => ({
    eventId,
    entries: Object.entries(rest).flatMap(([name, v]) => {
      const m = /^girdi_([0-9a-f-]{36})_(\d)$/.exec(name)
      return m ? [{ name, typeId: m[1]!, slot: Number(m[2]), value: v.trim().replace(/\s+/g, ' ') }] : []
    }),
  }))

export const teamSettingsSchema = z
  .object({ eventId: z.uuid(), teamCount: whole(1, 200), teamProgrammers: whole(0, 20), teamDesigners: whole(0, 20) })
  .refine((v) => v.teamProgrammers + v.teamDesigners > 0, { path: ['teamProgrammers'], message: 'Takımda en az bir kişi olmalı.' })
export const drawSchema = z.object({ eventId: z.uuid(), method: z.enum(['BALANCED', 'RANDOM'], 'Bir yöntem seç.'), onlyEligible: checkbox })
export const moveSchema = z.object({ eventId: z.uuid(), userId: z.uuid('Bir kişi seç.'), teamId: optionalId, category: z.union([z.literal(''), z.enum(['PROGRAMMER', 'DESIGNER'])]).default(''), reason })
export const leaveSchema = z.object({ eventId: z.uuid(), userId: z.uuid('Bir kişi seç.'), reason })

/** Yalnızca github.com/<hesap>/<depo>; sonradan yapılan istek de bu iki parçadan kurulur. */
const REPO = /^https:\/\/(?:www\.)?github\.com\/([a-z\d](?:[a-z\d]|-(?=[a-z\d])){0,38})\/([\w.-]{1,100}?)(?:\.git)?\/?$/i
export function githubRepo(url: string) {
  const m = REPO.exec(url)
  return m && !/^\.+$/.test(m[2]!) ? { owner: m[1]!, repo: m[2]! } : null
}
export const teamProfileSchema = z.object({
  teamId: z.uuid(),
  name: text(60, 'Takımınıza bir ad verin.'),
  profile: z.string().trim().max(1000, 'En fazla 1000 karakter yaz.').default(''),
  repoUrl: z.string().trim().max(200).default('').refine((v) => !v || githubRepo(v), 'https://github.com/hesap/depo biçiminde yaz.'),
})

export const themeSchema = z.object({
  eventId: z.uuid(), title: text(120, 'Temayı yaz.'), description: z.string().trim().max(3000, 'En fazla 3000 karakter yaz.').default(''), revealAt: localDate,
})
export const jamRulesSchema = z.object({ eventId: z.uuid(), jamRules: z.string().max(5000).transform((v) => v.split('\n').map((l) => l.trim()).filter(Boolean)) })
export const extendSchema = z.object({ eventId: z.uuid(), minutes: whole(5, 2880), reason })

export const taskSchema = z.object({ teamId: z.uuid(), title: text(160, 'Görevi yaz.'), assigneeId: optionalId })
export const taskUpdateSchema = z.object({ taskId: z.uuid(), status: z.enum(['TODO', 'DOING', 'DONE']), assigneeId: optionalId })
export const taskIdSchema = z.object({ taskId: z.uuid() })
export const devlogSchema = z.object({ teamId: z.uuid(), title: text(120, 'Başlık yaz.'), body: text(5000, 'Neler yaptığınızı yaz.') })
export const devlogIdSchema = z.object({ devlogId: z.uuid() })
export const supportSchema = z.object({ teamId: z.uuid(), title: text(120, 'Konuyu yaz.'), body: text(2000, 'Neye takıldığınızı anlat.') })
export const supportReplySchema = z.object({ requestId: z.uuid(), body: text(2000, 'Yanıtını yaz.') })
export const supportIdSchema = z.object({ requestId: z.uuid() })
