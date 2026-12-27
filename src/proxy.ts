import { NextResponse, type NextRequest } from 'next/server'
import { createBurstLimit } from '@/server/burst'

const dev = process.env.NODE_ENV === 'development'

const burst = createBurstLimit()
const MINUTE = 60_000

/** Kampüsteki herkes aynı adresten çıkabilir; bu yüzden adres sınırı geniş, oturum sınırı dardır. */
function tooFast(request: NextRequest) {
  const ip = request.headers.get('x-real-ip') ?? request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'yerel'
  const session = (request.cookies.get('__Host-oturum') ?? request.cookies.get('oturum'))?.value.slice(0, 64)
  return burst(`ip:${ip}`, 3000, MINUTE) || (session ? burst(`oturum:${session}`, 600, MINUTE) : 0)
}

/** Her istekte tek kullanımlık nonce üretir ve güvenlik başlıklarını ekler. */
export function proxy(request: NextRequest) {
  const wait = tooFast(request)
  if (wait) return new NextResponse('Çok hızlı istek gönderiyorsun. Biraz bekleyip yeniden dene.', { status: 429, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Retry-After': String(wait) } })
  // Oyun adresinde yalnızca oyun dosyaları, ana adreste ise her şey ama oyunlar vardır.
  const games = process.env.GAME_URL ? new URL(process.env.GAME_URL).host : ''
  const play = request.nextUrl.pathname.startsWith('/oyna/')
  if ((request.headers.get('host') === games) !== play) return new NextResponse('Bulunamadı', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8' } })
  // Oyun dosyalarının başlıklarını kendi adresi verir.
  if (play) return NextResponse.next()

  const nonce = btoa(crypto.randomUUID())
  const csp = [
    `default-src 'self'`,
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ''}`,
    // React'in style özelliği için gerekli; betik çalıştırmaz.
    `style-src 'self' 'unsafe-inline'`,
    `img-src 'self' data: blob:`,
    `media-src 'self' blob:`,
    `font-src 'self'`,
    `connect-src 'self'${dev ? ' ws:' : ''}`,
    `frame-src https://www.youtube-nocookie.com https://player.vimeo.com ${games && new URL(process.env.GAME_URL!).origin}`,
    `object-src 'none'`,
    `base-uri 'self'`,
    `form-action 'self'`,
    `frame-ancestors 'none'`,
  ].join('; ')
  const headers = new Headers(request.headers)
  headers.set('x-nonce', nonce)
  headers.set('content-security-policy', csp)
  const response = NextResponse.next({ request: { headers } })
  const h = response.headers
  h.set('Content-Security-Policy', csp)
  h.set('X-Content-Type-Options', 'nosniff')
  h.set('X-Frame-Options', 'DENY')
  h.set('Referrer-Policy', 'strict-origin-when-cross-origin')
  h.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()')
  // Başka site bu siteyi pencere olarak yönetemez, dosyalarını kendi sayfasına gömemez.
  h.set('Cross-Origin-Opener-Policy', 'same-origin')
  h.set('Cross-Origin-Resource-Policy', 'same-origin')
  if (!dev) h.set('Strict-Transport-Security', 'max-age=63072000; includeSubDomains')
  return response
}

export const config = { matcher: ['/((?!_next/static|_next/image|favicon.ico|icon.svg).*)'] }
