import 'server-only'
import { cookies, headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { cache } from 'react'
import { createSession, findSession, revokeSession } from '@/modules/auth/service'
import { AppError } from './errors'
import { can, type Permission } from './permissions'

const secure = process.env.NODE_ENV === 'production'
/** __Host- öneki çerezi HTTPS'e ve tek alan adına bağlar. */
const COOKIE = secure ? '__Host-oturum' : 'oturum'

export async function startSession(userId: string) {
  const agent = (await headers()).get('user-agent')
  const { token, expiresAt } = await createSession(userId, agent)
  ;(await cookies()).set(COOKIE, token, { httpOnly: true, secure, sameSite: 'lax', path: '/', expires: expiresAt })
}

/** Aynı istek içinde veritabanına bir kez gidilir. */
export const currentSession = cache(async () => {
  const token = (await cookies()).get(COOKIE)?.value
  return token ? findSession(token) : null
})

export type Viewer = NonNullable<Awaited<ReturnType<typeof currentSession>>>['user']

export async function endSession() {
  const session = await currentSession()
  if (session) await revokeSession(session.user.id, session.id)
  await clearSessionCookie()
}

export const clearSessionCookie = async () => void (await cookies()).delete(COOKIE)

/** API ve işlemler için: hata fırlatır. */
export async function requireUser(options?: { allowPasswordChange?: boolean }) {
  const session = await currentSession()
  if (!session) throw new AppError('UNAUTHENTICATED', 'Devam etmek için giriş yap.')
  if (session.user.mustChangePassword && !options?.allowPasswordChange) {
    throw new AppError('FORBIDDEN', 'Önce geçici parolanı değiştir.')
  }
  return session.user
}

export async function requirePermission(permission: Permission, eventId?: string) {
  const user = await requireUser()
  if (!can(user.roles, permission, eventId)) throw new AppError('FORBIDDEN', 'Bu işlem için yetkin yok.')
  return user
}

/** Sayfalar için: yönlendirir. */
export async function requirePageUser() {
  const session = await currentSession()
  if (!session) redirect('/giris')
  if (session.user.mustChangePassword) redirect('/parola-yenile')
  return session.user
}

export async function clientIp() {
  const h = await headers()
  return h.get('x-real-ip') ?? h.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'yerel'
}
