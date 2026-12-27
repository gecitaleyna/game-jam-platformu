import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { after } from 'next/server'
import nodemailer from 'nodemailer'
import { db, type Tx } from './db'
import { env } from './env'

type Mail = { dedupeKey: string; to: string; subject: string; body: string; eventId?: string }

const DAY = 86_400_000
/**
 * E-posta, onu doğuran işlemle aynı transaction'da kuyruğa yazılır. Aynı anahtar ikinci kez eklenmez.
 * Doğrulama ve parola bağlantıları (etkinliği olmayanlar) bir gün önce sıraya girmiş sayılır; toplu duyuruyu beklemez.
 */
export async function queueMail(tx: Tx, mail: Mail) {
  await tx.emailOutbox.createMany({
    data: { dedupeKey: mail.dedupeKey, recipient: mail.to, subject: mail.subject, body: mail.body, eventId: mail.eventId, ...(!mail.eventId && { nextTryAt: new Date(Date.now() - DAY) }) },
    skipDuplicates: true,
  })
}

export type Deliver = (mail: { to: string; subject: string; body: string }) => Promise<void>

/** Bir partinin bütün iletileri en çok üç bağlantıyla gider; e-posta sağlayıcısı çok sayıda eşzamanlı bağlantıyı reddeder. */
function openMail() {
  const e = env()
  const smtp = e.MAIL_TRANSPORT === 'smtp' ? nodemailer.createTransport({
    pool: true, maxConnections: 3,
    host: e.SMTP_HOST, port: e.SMTP_PORT, secure: e.SMTP_PORT === 465, requireTLS: e.SMTP_PORT !== 465,
    auth: { user: e.SMTP_USER, pass: e.SMTP_PASSWORD }, connectionTimeout: 10_000,
  }) : null
  const send: Deliver = async ({ to, subject, body }) => {
    if (smtp) {
      // .test adresleri gerçek değildir; canlı sitedeki demo hesapları için e-posta sunucusuna gidilmez.
      if (!to.endsWith('.test')) await smtp.sendMail({ from: e.MAIL_FROM, to, subject, text: body })
      return
    }
    const dir = path.join(process.cwd(), 'storage', 'mail')
    await mkdir(dir, { recursive: true })
    await writeFile(path.join(dir, `${Date.now()}-${to.replace(/[^a-z0-9]/gi, '_')}.txt`), `Kime: ${to}\nKonu: ${subject}\n\n${body}\n`)
  }
  return { send, close: () => smtp?.close() }
}

/** Başarısız gönderimi yeniden sıraya alır. Etkinlik koşulu, başka etkinliğin e-postasına dokunmayı engeller. */
export const retryMail = (tx: Tx, eventId: string, id: string) =>
  tx.emailOutbox.updateMany({ where: { id, eventId, status: { in: ['FAILED', 'PENDING'] } }, data: { status: 'PENDING', attempts: 0, nextTryAt: new Date() } })

const MAX_ATTEMPTS = 6

/**
 * Bekleyenleri gönderir. FOR UPDATE SKIP LOCKED sayesinde aynı anda çalışan iki işlem aynı
 * e-postayı almaz. Yarıda kalan (SENDING) kayıtlar 5 dakika sonra yeniden denenir.
 */
export async function sendPendingMail(limit = 20, custom?: Deliver, only?: string) {
  const batch = await db.$queryRaw<{ id: string; recipient: string; subject: string; body: string; attempts: number }[]>`
    UPDATE "EmailOutbox" SET "status" = 'SENDING', "attempts" = "attempts" + 1, "nextTryAt" = now() + interval '5 minutes'
    WHERE "id" IN (
      SELECT "id" FROM "EmailOutbox"
      WHERE "status" IN ('PENDING', 'SENDING') AND "nextTryAt" <= now() AND (${only ?? null}::text IS NULL OR "dedupeKey" = ${only ?? null})
      ORDER BY "nextTryAt" LIMIT ${limit} FOR UPDATE SKIP LOCKED)
    RETURNING "id", "recipient", "subject", "body", "attempts"`
  if (!batch.length) return { picked: 0, sent: 0 }
  const mail = custom ? { send: custom, close: () => undefined } : openMail()
  let sent = 0
  await Promise.all(
    batch.map(async (m) => {
      try {
        await mail.send({ to: m.recipient, subject: m.subject, body: m.body })
        // Gövdede tek kullanımlık bağlantı olabilir; gönderildikten sonra saklamıyoruz.
        await db.emailOutbox.update({ where: { id: m.id }, data: { status: 'SENT', sentAt: new Date(), lastError: null, body: '' } })
        sent++
      } catch (e) {
        await db.emailOutbox.update({
          where: { id: m.id },
          data: {
            status: m.attempts >= MAX_ATTEMPTS ? 'FAILED' : 'PENDING',
            lastError: (e instanceof Error ? e.message : 'Bilinmeyen hata').slice(0, 300),
            nextTryAt: new Date(Date.now() + 2 ** m.attempts * 60_000),
          },
        })
      }
    }),
  )
  mail.close()
  return { picked: batch.length, sent }
}

let running = false, waiting = false
/** Yanıttan sonra kuyruğu boşaltır. Aynı anda gelen isteklerin her biri ayrı gönderim açmaz; süren gönderim yenileri de alır. */
export const mailSoon = () => after(async () => {
  waiting = true
  if (running) return
  running = true
  try {
    while (waiting) {
      waiting = false
      if ((await sendPendingMail(50)).picked === 50) waiting = true
    }
  } finally { running = false }
})
