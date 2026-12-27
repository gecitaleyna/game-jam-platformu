import type { Tx } from '@/server/db'
import { env } from '@/server/env'
import { fill, templateOf, type TemplateKey } from './templates'

export type Person = { id: string; email: string; name: string }
type Vars = Record<string, string>
type Notice = {
  event: { id: string; name: string }
  template: TemplateKey
  people: Person[]
  /** Aynı anahtar aynı kişiye ikinci kez gitmez. */
  key: string
  /** Site içi adres; bildirim ve e-posta buraya götürür. */
  path: string
  vars?: Vars | ((p: Person) => Vars)
  /** Yalnızca e-postaya yazılacak bağlantı (tek kullanımlık belirteç içerebilir, bildirimde saklanmaz). */
  mailUrl?: string
}

/** Konuda satır sonu olamaz: kişinin yazdığı ad, e-postaya başlık ekleyemez. */
const oneLine = (v: string) => v.replace(/\s+/g, ' ').trim().slice(0, 200)

/**
 * Bütün etkinlik bildirimlerinin tek kapısı. Olayı doğuran işlemle aynı transaction'da hem
 * uygulama içi bildirimi hem e-postayı yazar; işlem geri alınırsa ikisi de hiç gitmemiş olur.
 */
export async function notify(tx: Tx, { event, template, people, key, path, vars, mailUrl }: Notice) {
  if (!people.length) return 0
  const base = templateOf(template)
  const { subject, body } = (await tx.mailTemplate.findUnique({ where: { eventId_key: { eventId: event.id, key: template } } })) ?? base
  const rows = people.map((p) => {
    const all = { etkinlik: event.name, ad: p.name, ...(typeof vars === 'function' ? vars(p) : vars) }
    return { p, title: oneLine(fill(subject, all)), body: fill(body, all) }
  })
  await tx.notification.createMany({ data: rows.map(({ p, title, body }) => ({ userId: p.id, eventId: event.id, key, title, body, path })), skipDuplicates: true })
  await tx.emailOutbox.createMany({
    data: rows.map(({ p, title, body }) => ({ eventId: event.id, dedupeKey: `${key}:${p.id}`, recipient: p.email, subject: title, body: `Merhaba ${p.name},\n\n${body}\n\n${base.link}: ${mailUrl ?? env().APP_URL + path}` })),
    skipDuplicates: true,
  })
  return rows.length
}

/** E-posta göndermeyen, yalnızca panelde görünen bildirim (etiket, yorum, moderasyon). */
export const tell = (tx: Tx, userIds: string[], n: { eventId: string; key: string; title: string; body: string; path: string }) =>
  tx.notification.createMany({ data: userIds.map((userId) => ({ userId, ...n, title: oneLine(n.title) })), skipDuplicates: true })
