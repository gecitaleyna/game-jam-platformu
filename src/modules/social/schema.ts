import { z } from 'zod'
import { checkbox, text } from '../event/schema'
import { videoEmbed } from '../game/schema'

export const MAX_PHOTOS = 6
export const MAX_VIDEO_BYTES = 30 * 1024 * 1024
export const REPORT_LABEL = { PRIVACY: 'Bu görselde ben varım, kalkmasını istiyorum', OFFENSIVE: 'Kırıcı veya uygunsuz', SPAM: 'Reklam ya da ilgisiz', OTHER: 'Başka bir neden' } as const

const optionalId = z.union([z.literal(''), z.uuid()]).default('').transform((v) => v || null)
const ids = (max: number, message: string) => z.string().max(2000).default('').transform((v) => [...new Set(v.split(',').filter(Boolean))]).pipe(z.array(z.uuid()).max(max, message))

const caption = z.string().trim().max(1000, 'En fazla 1000 karakter yaz.').default('')
export const postSchema = z.object({
  eventId: z.uuid(),
  caption,
  albumId: optionalId,
  visibility: z.enum(['EVENT', 'PUBLIC']),
  videoUrl: z.string().trim().max(300).default('').refine((v) => !v || videoEmbed(v), 'YouTube veya Vimeo video bağlantısı yaz.').transform((v) => v || null),
  people: ids(20, 'En fazla 20 kişi etiketle.'),
  teams: ids(10, 'En fazla 10 takım etiketle.'),
})
export const editPostSchema = z.object({ postId: z.uuid(), caption, albumId: optionalId, visibility: z.enum(['EVENT', 'PUBLIC']) })
export const postIdSchema = z.object({ postId: z.uuid() })
export const likeSchema = z.object({ postId: z.uuid(), on: checkbox })
export const commentSchema = z.object({ postId: z.uuid(), body: text(500, 'Yorumunu yaz.') })
export const commentIdSchema = z.object({ commentId: z.uuid() })
export const reportSchema = z.object({ postId: z.uuid(), commentId: optionalId, reason: z.enum(['PRIVACY', 'OFFENSIVE', 'SPAM', 'OTHER'], 'Bir neden seç.'), note: z.string().trim().max(500, 'En fazla 500 karakter yaz.').default('') })
export const moderateSchema = z.object({ postId: z.uuid(), decision: z.enum(['KEEP', 'HIDE', 'APPROVE', 'KEEP_PRIVATE']), note: z.string().trim().max(300, 'En fazla 300 karakter yaz.').default('') })
export const moderateCommentSchema = z.object({ commentId: z.uuid(), hide: checkbox })
export const albumSchema = z.object({ eventId: z.uuid(), albumId: optionalId, title: text(60, 'Albüme bir ad ver.') })
export const albumIdSchema = z.object({ albumId: z.uuid() })
export const mediaSettingsSchema = z.object({ eventId: z.uuid(), mediaApproval: checkbox })

/** Adres çubuğundaki süzgeçler; bozuk değer yok sayılır. */
export const filterSchema = z.object({
  album: z.uuid().optional().catch(undefined),
  gun: z.iso.date().optional().catch(undefined),
  takim: z.uuid().optional().catch(undefined),
  kim: z.enum(['ben', 'etiket']).optional().catch(undefined),
  sayfa: z.coerce.number().int().min(1).max(1000).catch(1),
})
export type Filters = z.infer<typeof filterSchema>
