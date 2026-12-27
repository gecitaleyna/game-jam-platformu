import type { z } from 'zod'
import { audit } from '@/server/audit'
import { db } from '@/server/db'
import { can } from '@/server/permissions'
import { lockEvent, type Actor } from '../event/admin'
import type { templateKeySchema, templateSchema } from './schema'
import { templateOf } from './templates'

export const listTemplateEdits = async (actor: Actor, eventId: string) => (can(actor.roles, 'event:edit', eventId) ? db.mailTemplate.findMany({ where: { eventId } }) : [])

/** Varsayılanla aynı metin kaydedilirse ayrı satır tutulmaz. */
export const saveTemplate = (actor: Actor, { eventId, key, subject, body }: z.infer<typeof templateSchema>) =>
  db.$transaction(async (tx) => {
    await lockEvent(tx, actor, eventId)
    const base = templateOf(key)
    const text = body.replaceAll('\r\n', '\n')
    if (subject === base.subject && text === base.body) await tx.mailTemplate.deleteMany({ where: { eventId, key } })
    else await tx.mailTemplate.upsert({ where: { eventId_key: { eventId, key } }, create: { eventId, key, subject, body: text, updatedById: actor.id }, update: { subject, body: text, updatedById: actor.id } })
    await audit({ actorId: actor.id, eventId, action: 'eposta_metni.kaydedildi', entity: 'MailTemplate', entityId: key }, tx)
  })

export const resetTemplate = (actor: Actor, { eventId, key }: z.infer<typeof templateKeySchema>) =>
  db.$transaction(async (tx) => {
    await lockEvent(tx, actor, eventId)
    await tx.mailTemplate.deleteMany({ where: { eventId, key } })
    await audit({ actorId: actor.id, eventId, action: 'eposta_metni.sifirlandi', entity: 'MailTemplate', entityId: key }, tx)
  })
