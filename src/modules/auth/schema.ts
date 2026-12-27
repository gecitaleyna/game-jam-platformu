import { z } from 'zod'

export const email = z.email('Geçerli bir e-posta yaz.').trim().toLowerCase().max(200)
export const password = z
  .string()
  .min(12, 'Parola en az 12 karakter olmalı.')
  .max(128, 'Parola en fazla 128 karakter olabilir.')

const repeated = <T extends { parola: string; parolaTekrar: string }>(v: T) => v.parola === v.parolaTekrar
const mismatch = { path: ['parolaTekrar'], message: 'Parolalar aynı değil.' }

export const loginSchema = z.object({ email, parola: z.string().min(1, 'Parolanı yaz.').max(128) })
export const registerSchema = z
  .object({
    name: z.string().trim().min(3, 'Adını ve soyadını yaz.').max(100),
    email,
    parola: password,
    parolaTekrar: z.string(),
  })
  .refine(repeated, mismatch)
export const forgotSchema = z.object({ email })
export const verifySchema = z.object({ token: z.string().min(20).max(100), parola: z.string().min(1, 'Parolanı yaz.').max(128) })
export const resetSchema = z
  .object({ token: z.string().min(20).max(100), parola: password, parolaTekrar: z.string() })
  .refine(repeated, mismatch)
export const changePasswordSchema = z
  .object({ mevcutParola: z.string().min(1, 'Mevcut parolanı yaz.').max(128), parola: password, parolaTekrar: z.string() })
  .refine(repeated, mismatch)
export const profileSchema = z.object({ name: z.string().trim().min(3, 'Adını ve soyadını yaz.').max(100) })
