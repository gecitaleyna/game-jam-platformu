import type { TokenType } from '@/generated/prisma/enums'
import { audit } from '@/server/audit'
import { hashPassword, newToken, sha256, verifyPassword } from '@/server/crypto'
import { db, isUniqueViolation, type Tx } from '@/server/db'
import { env } from '@/server/env'
import { AppError } from '@/server/errors'
import { queueMail } from '@/server/mail'
import { clearRateLimit, rateLimit } from '@/server/rate-limit'
import { assertStrong } from './strength'

const SESSION_DAYS = 7
const TOKEN_MINUTES: Record<TokenType, number> = { VERIFY_EMAIL: 24 * 60, RESET_PASSWORD: 30, ACTIVATE: 72 * 60 }
const BAD_LOGIN = 'E-posta veya parola hatalı.'
const BAD_TOKEN = 'Bağlantı geçersiz, kullanılmış veya süresi dolmuş.'

// ── Oturum ──

export async function createSession(userId: string, userAgent: string | null) {
  const token = newToken()
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86_400_000)
  await db.session.create({ data: { userId, tokenHash: sha256(token), expiresAt, userAgent: userAgent?.slice(0, 200) } })
  return { token, expiresAt }
}

export async function findSession(token: string) {
  const session = await db.session.findUnique({
    where: { tokenHash: sha256(token) },
    select: {
      id: true, expiresAt: true, revokedAt: true, lastSeenAt: true,
      user: {
        select: {
          id: true, name: true, email: true, status: true, mustChangePassword: true,
          roles: { select: { role: true, eventId: true } },
        },
      },
    },
  })
  if (!session || session.revokedAt || session.expiresAt < new Date() || session.user.status !== 'ACTIVE') return null
  if (Date.now() - session.lastSeenAt.getTime() > 5 * 60_000) {
    await db.session.updateMany({ where: { id: session.id }, data: { lastSeenAt: new Date() } })
  }
  return session
}

export const listSessions = (userId: string) =>
  db.session.findMany({
    where: { userId, revokedAt: null, expiresAt: { gt: new Date() } },
    orderBy: { lastSeenAt: 'desc' },
    select: { id: true, userAgent: true, createdAt: true, lastSeenAt: true },
  })

/** userId koşulu, başkasının oturumunun kapatılmasını engeller. */
export const revokeSession = (userId: string, id: string) =>
  db.session.updateMany({ where: { id, userId, revokedAt: null }, data: { revokedAt: new Date() } })

export async function revokeOthers(userId: string, sessionId: string) {
  const { count } = await revokeAll(db, userId, sessionId)
  if (count) await audit({ actorId: userId, action: 'oturum.digerleri_kapandi', entity: 'User', entityId: userId, data: { oturum: count } })
  return count
}

const revokeAll = (tx: Tx, userId: string, exceptId?: string) =>
  tx.session.updateMany({ where: { userId, revokedAt: null, NOT: { id: exceptId } }, data: { revokedAt: new Date() } })

// ── Tek kullanımlık bağlantı ──

const closeTokens = (tx: Tx, userId: string, type: TokenType) =>
  tx.authToken.updateMany({ where: { userId, type, usedAt: null }, data: { usedAt: new Date() } })

export async function issueToken(tx: Tx, userId: string, type: TokenType, expiresAt = new Date(Date.now() + TOKEN_MINUTES[type] * 60_000)) {
  // Doğrulama bağlantısında eskiler açık kalır: e-posta geç gelirse kişi hangisine tıklarsa tıklasın hesabı açılır.
  // Hepsi aynı adrese gider ve son yazılan parolayı ister; hesap açılınca verifyEmail kalanları kapatır.
  if (type !== 'VERIFY_EMAIL') await closeTokens(tx, userId, type)
  const token = newToken()
  const row = await tx.authToken.create({
    data: { userId, type, tokenHash: sha256(token), expiresAt },
  })
  return { token, id: row.id }
}

/** Koşullu UPDATE atomiktir: aynı bağlantı aynı anda iki kez kullanılsa da yalnızca biri başarılı olur. */
async function consumeToken(tx: Tx, token: string, type: TokenType) {
  const [row] = await tx.authToken.updateManyAndReturn({
    where: { tokenHash: sha256(token), type, usedAt: null, expiresAt: { gt: new Date() } },
    data: { usedAt: new Date() },
  })
  if (!row) throw new AppError('INVALID', BAD_TOKEN)
  return row.userId
}

/** Hata işlemi geri alır, böylece bağlantı harcanmaz ve kişi başka bir parola deneyebilir. */
async function assertNew(tx: Tx, userId: string, password: string) {
  const user = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: { name: true, email: true } })
  assertStrong(password, [user.name, user.email.split('@')[0]!])
}

// ── İşlemler ──

export async function login(email: string, password: string, ip: string) {
  const key = `giris:${sha256(email)}`
  await rateLimit(`giris-ip:${ip}`, 50, 900)
  await rateLimit(key, 6, 900)
  const user = await db.user.findUnique({ where: { email }, select: { id: true, passwordHash: true, status: true } })
  const ok = await verifyPassword(user?.passwordHash, password)
  if (!user || !ok) {
    // Hesap yoksa yazılmaz: denenen adresler kişisel veri olabilir.
    if (user) await audit({ actorId: null, action: 'oturum.basarisiz', entity: 'User', entityId: user.id })
    throw new AppError('INVALID', BAD_LOGIN)
  }
  if (user.status === 'PENDING') throw new AppError('FORBIDDEN', 'Önce e-postana gelen bağlantıyla hesabını doğrula.')
  if (user.status === 'DISABLED') throw new AppError('FORBIDDEN', 'Hesabın kapalı. Organizatörle iletişime geç.')
  await clearRateLimit(key)
  await audit({ actorId: user.id, action: 'oturum.acildi', entity: 'User', entityId: user.id })
  return user.id
}

/** Yanıt, e-postanın kayıtlı olup olmadığını belli etmez. */
export async function register(input: { name: string; email: string; parola: string }, ip: string) {
  const domain = input.email.split('@')[1] ?? ''
  if (!env().STUDENT_EMAIL_DOMAINS.includes(domain)) {
    throw new AppError('INVALID', 'İşaretli alanları düzelt.', {
      email: `Yalnızca BAÜN öğrenci e-postası kullanılabilir (@${env().STUDENT_EMAIL_DOMAINS[0]}).`,
    })
  }
  assertStrong(input.parola, [input.name, input.email.split('@')[0]!])
  await rateLimit(`kayit-ip:${ip}`, 20, 3600)
  await rateLimit(`kayit:${sha256(input.email)}`, 4, 3600)
  const passwordHash = await hashPassword(input.parola)
  try {
    await db.$transaction(async (tx) => {
      const found = await tx.user.findUnique({ where: { email: input.email } })
      if (found && found.status !== 'PENDING') {
        await queueMail(tx, {
          dedupeKey: `zaten-kayitli:${found.id}:${new Date().toISOString().slice(0, 13)}`,
          to: input.email,
          subject: 'Bu e-postayla zaten hesabın var',
          body: `Merhaba ${found.name},\n\nBu adresle yeniden kayıt olunmaya çalışıldı. Giriş yap: ${env().APP_URL}/giris\nParolanı unuttuysan: ${env().APP_URL}/parola-sifirla\n\nBu sen değilsen bir şey yapmana gerek yok.`,
        })
        return
      }
      // Doğrulanmamış kayıt e-postanın sahibini kanıtlamaz; son deneyen bilgilerini günceller.
      const user = found
        ? await tx.user.update({ where: { id: found.id }, data: { name: input.name, passwordHash } })
        : await tx.user.create({ data: { name: input.name, email: input.email, passwordHash } })
      const { token, id } = await issueToken(tx, user.id, 'VERIFY_EMAIL')
      await queueMail(tx, {
        dedupeKey: `dogrula:${id}`,
        to: user.email,
        subject: 'E-postanı doğrula',
        body: `Merhaba ${user.name},\n\nHesabını açmak için bu bağlantıya tıkla (24 saat geçerli):\n${env().APP_URL}/dogrula?token=${token}`,
      })
    })
  } catch (e) {
    // Aynı anda iki kayıt: ikincisi de aynı genel yanıtı alır.
    if (!isUniqueViolation(e)) throw e
  }
}

/**
 * Doğrulama parolayı da ister. Aksi hâlde başkasının adresiyle kayıt açan biri, adres sahibi
 * bağlantıya tıkladığında kendi bildiği parolayla o hesaba girebilirdi (pre-hijacking).
 */
export async function verifyEmail(token: string, password: string) {
  await rateLimit(`dogrula:${sha256(token)}`, 8, 900)
  return db.$transaction(async (tx) => {
    const userId = await consumeToken(tx, token, 'VERIFY_EMAIL')
    const user = await tx.user.findUniqueOrThrow({ where: { id: userId } })
    if (!(await verifyPassword(user.passwordHash, password))) {
      throw new AppError('INVALID', 'İşaretli alanları düzelt.', { parola: 'Parola, kayıt olurken yazdığınla aynı değil. Birden çok kez kaydolduysan en son yazdığın geçerli.' })
    }
    if (user.status !== 'PENDING') throw new AppError('INVALID', BAD_TOKEN)
    await tx.user.update({ where: { id: userId }, data: { status: 'ACTIVE', emailVerifiedAt: new Date() } })
    await closeTokens(tx, userId, 'VERIFY_EMAIL')
    await audit({ actorId: userId, action: 'hesap.dogrulandi', entity: 'User', entityId: userId }, tx)
    return userId
  })
}

export async function requestReset(email: string, ip: string) {
  await rateLimit(`sifirla-ip:${ip}`, 20, 3600)
  await rateLimit(`sifirla:${sha256(email)}`, 4, 3600)
  await db.$transaction(async (tx) => {
    const user = await tx.user.findUnique({ where: { email } })
    if (user?.status !== 'ACTIVE') return
    const { token, id } = await issueToken(tx, user.id, 'RESET_PASSWORD')
    await queueMail(tx, {
      dedupeKey: `sifirla:${id}`,
      to: user.email,
      subject: 'Parolanı sıfırla',
      body: `Merhaba ${user.name},\n\nYeni parola belirlemek için (30 dakika geçerli, bir kez kullanılır):\n${env().APP_URL}/parola-sifirla/yeni?token=${token}\n\nBu isteği sen yapmadıysan bu e-postayı yok say.`,
    })
  })
}

export async function resetPassword(token: string, password: string) {
  const passwordHash = await hashPassword(password)
  await db.$transaction(async (tx) => {
    const userId = await consumeToken(tx, token, 'RESET_PASSWORD')
    await assertNew(tx, userId, password)
    await tx.user.update({ where: { id: userId }, data: { passwordHash, mustChangePassword: false } })
    await revokeAll(tx, userId)
    await audit({ actorId: userId, action: 'parola.sifirlandi', entity: 'User', entityId: userId }, tx)
  })
}

/** Parolası olmayan (kabul edilince açılan) hesabı, davet e-postasındaki tek kullanımlık bağlantıyla açar. */
export async function activateAccount(token: string, password: string) {
  const passwordHash = await hashPassword(password)
  return db.$transaction(async (tx) => {
    const userId = await consumeToken(tx, token, 'ACTIVATE')
    await assertNew(tx, userId, password)
    const { count } = await tx.user.updateMany({
      where: { id: userId, status: { not: 'DISABLED' } },
      data: { passwordHash, mustChangePassword: false, status: 'ACTIVE', emailVerifiedAt: new Date() },
    })
    if (!count) throw new AppError('FORBIDDEN', 'Hesabın kapalı. Organizatörle iletişime geç.')
    await revokeAll(tx, userId)
    await audit({ actorId: userId, action: 'hesap.etkinlestirildi', entity: 'User', entityId: userId }, tx)
    return userId
  })
}

export async function changePassword(userId: string, sessionId: string, current: string, next: string) {
  await rateLimit(`parola:${userId}`, 6, 900)
  const user = await db.user.findUniqueOrThrow({ where: { id: userId } })
  if (!(await verifyPassword(user.passwordHash, current))) {
    throw new AppError('INVALID', 'İşaretli alanları düzelt.', { mevcutParola: 'Mevcut parola hatalı.' })
  }
  assertStrong(next, [user.name, user.email.split('@')[0]!])
  if (current === next) throw new AppError('INVALID', 'İşaretli alanları düzelt.', { parola: 'Yeni parola eskisinden farklı olmalı.' })
  const passwordHash = await hashPassword(next)
  await db.$transaction(async (tx) => {
    await tx.user.update({ where: { id: userId }, data: { passwordHash, mustChangePassword: false } })
    await revokeAll(tx, userId, sessionId)
    await audit({ actorId: userId, action: 'parola.degisti', entity: 'User', entityId: userId }, tx)
  })
}
