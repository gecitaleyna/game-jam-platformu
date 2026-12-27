import { z } from 'zod'
import { localDate, text } from '../event/schema'
import { githubRepo } from '../jam/schema'

/** Yalnızca bilinen video siteleri; oynatıcı adresi kullanıcının yazdığından değil, ayıklanan kimlikten kurulur. */
export function videoEmbed(url: string) {
  const yt = /^https:\/\/(?:(?:www\.|m\.)?youtube\.com\/(?:watch\?(?:[^#]*&)?v=|shorts\/|embed\/)|youtu\.be\/)([\w-]{11})(?![\w-])/.exec(url)
  if (yt) return `https://www.youtube-nocookie.com/embed/${yt[1]}`
  const vimeo = /^https:\/\/(?:www\.)?vimeo\.com\/(\d{6,12})(?!\d)/.exec(url)
  return vimeo ? `https://player.vimeo.com/video/${vimeo[1]}?dnt=1` : null
}
const httpsUrl = z.string().trim().max(500).default('').refine((v) => {
  if (!v) return true
  try {
    const u = new URL(v)
    return u.protocol === 'https:' && !u.username && !u.password
  } catch {
    return false
  }
}, 'https:// ile başlayan bir adres yaz.')

export const gameSchema = z
  .object({
    teamId: z.uuid(),
    title: text(80, 'Oyuna bir ad ver.'),
    description: text(4000, 'Oyunu anlat.'),
    genre: text(60, 'Türünü yaz.'),
    engine: text(60, 'Kullandığınız motoru yaz.'),
    technologies: z.string().max(600).default('').transform((v) => [...new Set(v.split(',').map((t) => t.trim()).filter(Boolean))]).pipe(z.array(z.string().max(40, 'Her biri en fazla 40 karakter olabilir.')).max(12, 'En fazla 12 teknoloji yaz.')),
    instructions: text(2000, 'Nasıl oynandığını yaz.'),
    videoUrl: z.string().trim().max(300).default('').refine((v) => !v || videoEmbed(v), 'YouTube veya Vimeo video bağlantısı yaz.'),
    repoUrl: z.string().trim().max(200).default('').refine((v) => !v || githubRepo(v), 'https://github.com/hesap/depo biçiminde yaz.'),
  })
  .catchall(z.string())
  .transform((v, ctx) => {
    const { teamId, title, description, genre, engine, technologies, instructions, videoUrl, repoUrl, ...rest } = v
    const duties: Record<string, string> = {}
    for (const [name, raw] of Object.entries(rest)) {
      const m = /^gorev_([0-9a-f-]{36})$/.exec(name)
      if (!m) continue
      const duty = String(raw).trim()
      if (!duty || duty.length > 120) ctx.addIssue({ code: 'custom', path: [name], message: duty ? 'En fazla 120 karakter yaz.' : 'Görevini yaz.' })
      duties[m[1]!] = duty
    }
    return { teamId, duties, data: { title, description, genre, engine, technologies, instructions, videoUrl: videoUrl || null, repoUrl: repoUrl || null } }
  })

export const versionSchema = z.object({ teamId: z.uuid(), notes: text(1000, 'Bu sürümde ne değişti, kısaca yaz.'), downloadUrl: httpsUrl })
export const versionIdSchema = z.object({ versionId: z.uuid() })
export const shotIdSchema = z.object({ shotId: z.uuid() })
export const publishSchema = z.object({ gameId: z.uuid(), publish: z.enum(['1', '0']).transform((v) => v === '1') })
export const publishAllSchema = z.object({ eventId: z.uuid() })
export const lateSchema = z.object({ teamId: z.uuid(), until: localDate, reason: z.string().trim().min(5, 'Kısa bir gerekçe yaz.').max(300, 'En fazla 300 karakter yaz.') })
