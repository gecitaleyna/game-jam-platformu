import { createHash, randomBytes } from 'node:crypto'
import { hash, verify } from '@node-rs/argon2'

/** OWASP Password Storage önerisi: Argon2id, 19 MiB, 2 tur. */
const OPTIONS = { memoryCost: 19456, timeCost: 2, parallelism: 1 }

export const hashPassword = (password: string) => hash(password, OPTIONS)

let decoy: Promise<string> | undefined

/** Hesap yoksa da aynı işi yapar; yanıt süresinden e-postanın kayıtlı olduğu anlaşılmaz. */
export async function verifyPassword(stored: string | null | undefined, password: string) {
  const target = stored ?? (await (decoy ??= hashPassword(randomBytes(16).toString('hex'))))
  const ok = await verify(target, password)
  return ok && Boolean(stored)
}

export const newToken = () => randomBytes(32).toString('base64url')
export const sha256 = (value: string | Uint8Array) => createHash('sha256').update(value).digest('hex')
