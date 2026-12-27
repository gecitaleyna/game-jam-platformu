import { createHmac, timingSafeEqual } from 'node:crypto'
import { db } from '@/server/db'
import { env } from '@/server/env'
import { AppError } from '@/server/errors'
import { storage } from '@/server/storage'
import { typeOf } from './package'

/**
 * Yüklenen oyunlar başkasının kodudur. Ayrı bir adreste ve sandbox içinde çalışırlar: oturum çerezi o adrese
 * hiç gitmez, oyun ana siteyi okuyamaz, dışarıya istek atamaz. O adreste oturum olmadığı için izin,
 * ana sitede yetki denetlendikten sonra üretilen kısa ömürlü imzayla taşınır.
 */
const TTL = 6 * 3_600_000
const sign = (value: string) => createHmac('sha256', `oyun:${env().CRON_SECRET}`).update(value).digest('base64url')

/** Yalnızca yetki denetiminden geçmiş sayfalar çağırır. */
export function playUrl(versionId: string, now = Date.now()) {
  // Süre saate yuvarlanır; sayfa yenilenince adres değişmez, tarayıcı oyunu yeniden indirmez.
  const body = `${versionId}.${Math.ceil((now + TTL) / 3_600_000) * 3_600_000}`
  return `${env().GAME_URL}/oyna/${body}.${sign(body)}/index.html`
}

export function readTicket(ticket: string, now = Date.now()) {
  const m = /^([0-9a-f-]{36})\.(\d{13})\.([\w-]{43})$/.exec(ticket)
  if (!m) return null
  const given = Buffer.from(m[3]!)
  const expected = Buffer.from(sign(`${m[1]}.${m[2]}`))
  return given.length === expected.length && timingSafeEqual(given, expected) && Number(m[2]) > now ? m[1]! : null
}

export async function readAsset(ticket: string, path: string) {
  const versionId = readTicket(ticket)
  const asset = versionId && (await db.gameAsset.findUnique({ where: { versionId_path: { versionId, path } } }))
  if (!asset) throw new AppError('NOT_FOUND', 'Dosya bulunamadı.')
  return { data: await storage.get(asset.storageKey), ...typeOf(path) }
}

export function gameHeaders() {
  const game = new URL(env().GAME_URL).origin
  return {
    'Content-Security-Policy': [
      'sandbox allow-scripts allow-pointer-lock',
      `default-src ${game} data: blob:`,
      `script-src ${game} blob: 'unsafe-inline' 'unsafe-eval'`,
      `style-src ${game} 'unsafe-inline'`,
      `connect-src ${game} data: blob:`,
      `worker-src ${game} blob:`,
      `object-src 'none'`, `base-uri 'none'`, `form-action 'none'`,
      `frame-ancestors ${new URL(env().APP_URL).origin}`,
    ].join('; '),
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
    // Sandbox içindeki sayfanın kaynağı "null" olduğundan kendi dosyalarını okuması için gerekir; bu adreste gizli veri yoktur.
    'Access-Control-Allow-Origin': '*',
    'Cross-Origin-Resource-Policy': 'cross-origin',
    'Cache-Control': 'private, max-age=3600',
  }
}
