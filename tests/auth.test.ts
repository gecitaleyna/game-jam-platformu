import { randomUUID } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { changePassword, createSession, findSession, login, register, requestReset, resetPassword, verifyEmail } from '@/modules/auth/service'
import { grantRole, revokeRole, setUserActive } from '@/modules/user/service'
import { hashPassword } from '@/server/crypto'
import { db } from '@/server/db'
import { makeUser, winners } from './helpers'

const ip = () => randomUUID()
const mail = () => `${randomUUID()}@ogr.test.edu.tr`
const GOOD = 'uzun-bir-parola-1'

async function tokenFor(email: string) {
  const row = await db.emailOutbox.findFirstOrThrow({ where: { recipient: email }, orderBy: { createdAt: 'desc' } })
  return row.body.match(/token=([\w-]+)/)![1]!
}

describe('kayıt ve doğrulama', () => {
  it('öğrenci e-postası dışındaki adresi reddeder', async () => {
    await expect(register({ name: 'Ali Veli', email: 'a@gmail.com', parola: GOOD }, ip())).rejects.toMatchObject({ fields: { email: expect.any(String) } })
  })

  it('doğrulanmadan giriş yapılamaz; bağlantı bir kez çalışır', async () => {
    const email = mail()
    await register({ name: 'Ali Veli', email, parola: GOOD }, ip())
    await expect(login(email, GOOD, ip())).rejects.toThrow('doğrula')
    const token = await tokenFor(email)
    expect(await winners([1, 2, 3].map(() => verifyEmail(token, GOOD)))).toBe(1)
    await expect(verifyEmail(token, GOOD)).rejects.toThrow('geçersiz')
    await expect(login(email, GOOD, ip())).resolves.toBeTypeOf('string')
  })

  it('saldırganın parolasıyla açılmış kaydı e-posta sahibi farkında olmadan etkinleştiremez', async () => {
    const email = mail()
    await register({ name: 'Saldırgan', email, parola: 'mavi-kedi-gece-9' }, ip())
    await expect(verifyEmail(await tokenFor(email), GOOD)).rejects.toMatchObject({ fields: { parola: expect.any(String) } })
    expect((await db.user.findUniqueOrThrow({ where: { email } })).status).toBe('PENDING')
  })

  it('e-posta geç gelip kişi yeniden kaydolursa ilk bağlantı da son parolayla çalışır, sonra hepsi kapanır', async () => {
    const email = mail(), SON = 'mavi-kedi-gece-9'
    await register({ name: 'Ali Veli', email, parola: GOOD }, ip())
    const ilk = await tokenFor(email)
    await register({ name: 'Ali Veli', email, parola: SON }, ip())
    const son = await tokenFor(email)
    await expect(verifyEmail(ilk, GOOD)).rejects.toMatchObject({ fields: { parola: expect.stringContaining('en son') } })
    await verifyEmail(ilk, SON)
    await expect(verifyEmail(son, SON)).rejects.toThrow('geçersiz')
    expect(await db.authToken.count({ where: { user: { email }, usedAt: null } })).toBe(0)
  })
})

describe('oturum ve parola', () => {
  it('art arda hatalı girişleri sınırlar', async () => {
    const user = await makeUser([], await hashPassword(GOOD))
    for (let i = 0; i < 6; i++) await expect(login(user.email, 'yanlis', ip())).rejects.toThrow('hatalı')
    await expect(login(user.email, GOOD, ip())).rejects.toMatchObject({ code: 'RATE_LIMITED' })
  })

  it('parola değişince diğer oturumlar kapanır', async () => {
    const user = await makeUser([], await hashPassword(GOOD))
    const [a, b] = [await createSession(user.id, null), await createSession(user.id, null)]
    const current = await findSession(a.token)
    await changePassword(user.id, current!.id, GOOD, 'yepyeni-uzun-parola')
    expect(await findSession(a.token)).not.toBeNull()
    expect(await findSession(b.token)).toBeNull()
  })

  it('sıfırlama bağlantısı tek kullanımlıktır ve süresi dolar', async () => {
    const user = await makeUser([], await hashPassword(GOOD))
    await requestReset(user.email, ip())
    const token = await tokenFor(user.email)
    await db.authToken.updateMany({ where: { userId: user.id }, data: { expiresAt: new Date(0) } })
    await expect(resetPassword(token, 'yepyeni-uzun-parola')).rejects.toThrow('geçersiz')
    await db.authToken.updateMany({ where: { userId: user.id }, data: { expiresAt: new Date(Date.now() + 60_000) } })
    expect(await winners([1, 2].map(() => resetPassword(token, 'yepyeni-uzun-parola')))).toBe(1)
  })

  it('hesap kapatılınca açık oturum da geçersiz olur', async () => {
    const [admin, user] = [await makeUser(), await makeUser()]
    const { token } = await createSession(user.id, null)
    await setUserActive(admin.id, user.id, false)
    expect(await findSession(token)).toBeNull()
  })
})

describe('roller', () => {
  it('aynı rol iki kez verilmez ve etkinliksiz organizatör kaydedilemez', async () => {
    const user = await makeUser()
    expect(await winners([1, 2, 3].map(() => grantRole(user.id, { userId: user.id, role: 'SYSTEM_ADMIN', eventId: null })))).toBe(1)
    await expect(db.roleAssignment.create({ data: { userId: user.id, role: 'ORGANIZER', eventId: null } })).rejects.toThrow()
  })

  it('son yöneticinin yetkisi eşzamanlı isteklerde de kaldırılamaz', async () => {
    await db.roleAssignment.deleteMany({ where: { role: 'SYSTEM_ADMIN' } })
    const [a, b] = await Promise.all([makeUser([{ role: 'SYSTEM_ADMIN', eventId: null }]), makeUser([{ role: 'SYSTEM_ADMIN', eventId: null }])])
    expect(await winners([revokeRole(a.id, a.roles[0]!.id), revokeRole(b.id, b.roles[0]!.id)])).toBe(1)
  })
})
