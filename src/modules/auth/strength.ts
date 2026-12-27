import { AppError } from '@/server/errors'

// Uzunluk kuralını geçip yine de ilk denenen parolalar. Uzun olan önce çıkarılır.
const COMMON = ['qwertyuiop', '1234567890', '0987654321', 'asdfghjkl', 'zxcvbnm', '123456789', '987654321', 'balikesir', 'iloveyou', 'universite', 'password', 'gamejam', 'ogrenci', 'welcome', 'qwerty', 'parola', 'admin', 'sifre', '123456', '1234', '2024', '2025', '2026']
const plain = (v: string) => v.toLocaleLowerCase('tr').replace(/ı/g, 'i').normalize('NFD').replace(/[\u0300-\u036f]/g, '')

/** Bilinen kalıplar ve kişinin kendi bilgileri çıkarılınca geriye anlamlı bir şey kalmalı. */
export function isGuessable(password: string, personal: string[] = []) {
  const own = personal.flatMap((p) => plain(p).split(/[^a-z0-9]+/)).filter((p) => p.length >= 4)
  const rest = [...own, ...COMMON].sort((a, b) => b.length - a.length).reduce((v, word) => v.replaceAll(word, ''), plain(password))
  return new Set(rest).size < 5
}

export function assertStrong(password: string, personal: string[]) {
  if (isGuessable(password, personal)) throw new AppError('INVALID', 'İşaretli alanları düzelt.', { parola: 'Bu parola kolay tahmin edilir. Birkaç ilgisiz sözcüğü yan yana yaz.' })
}
