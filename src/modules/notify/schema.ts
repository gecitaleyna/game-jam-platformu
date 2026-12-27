import { z } from 'zod'
import { checkbox, localDate, text, whole } from '../event/schema'
import { TEMPLATE_KEYS, unknownVars, type TemplateKey } from './templates'

export const AUDIENCE = ['APPLICANT', 'PARTICIPANT', 'INSTRUCTOR', 'ASSISTANT', 'JUDGE', 'ORGANIZER'] as const
export const AUDIENCE_LABEL: Record<(typeof AUDIENCE)[number], string> = {
  APPLICANT: 'Başvuru yapanlar', PARTICIPANT: 'Katılımcılar', INSTRUCTOR: 'Eğitmenler', ASSISTANT: 'Yardımcı eğitmenler', JUDGE: 'Jüri', ORGANIZER: 'Organizatörler',
}

export const announcementSchema = z
  .object({
    eventId: z.uuid(),
    announcementId: z.union([z.literal(''), z.uuid()]).default(''),
    title: text(120, 'Başlık yaz.'),
    body: text(4000, 'Duyuru metnini yaz.'),
    onEventPage: checkbox,
    byMail: checkbox,
    publishAt: z.union([z.literal(''), localDate]).default(''),
  })
  .catchall(z.string())
  .transform(({ eventId, announcementId, title, body, onEventPage, byMail, publishAt, ...rest }, ctx) => {
    const audience = AUDIENCE.filter((a) => rest[`kime_${a}`] === '1')
    if (!audience.length) ctx.addIssue({ code: 'custom', path: ['kime'], message: 'En az bir grup seç.' })
    return { eventId, announcementId, data: { title, body, onEventPage, byMail, audience }, publishAt: publishAt || null }
  })
export const announcementIdSchema = z.object({ announcementId: z.uuid() })
export const reminderSchema = z.object({ eventId: z.uuid(), reminderHours: whole(0, 168) })

const templateKey = z.enum(TEMPLATE_KEYS as [TemplateKey, ...TemplateKey[]])
export const templateSchema = z
  .object({ eventId: z.uuid(), key: templateKey, subject: text(150, 'Konu yaz.').refine((v) => !/[\r\n]/.test(v), 'Konu tek satır olmalı.'), body: text(4000, 'Metni yaz.') })
  .superRefine((v, ctx) => {
    for (const field of ['subject', 'body'] as const) {
      const wrong = unknownVars(v.key, v[field])
      if (wrong.length) ctx.addIssue({ code: 'custom', path: [field], message: `Bu metinde kullanılamayan alan: ${wrong.map((w) => `{${w}}`).join(', ')}` })
    }
  })
export const templateKeySchema = z.object({ eventId: z.uuid(), key: templateKey })
export const notificationIdSchema = z.object({ id: z.uuid() })
