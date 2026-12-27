import type { NextConfig } from 'next'

const config: NextConfig = {
  poweredByHeader: false,
  outputFileTracingExcludes: { '/*': ['./storage/**'] },
  outputFileTracingIncludes: { '/api/**': ['./assets/fonts/*.ttf'] },
  serverExternalPackages: ['@node-rs/argon2', 'pg', 'nodemailer', 'pdfkit'],
  // Kalıcı geliştirme önbelleği Windows'ta bozulup sunucuyu düşürdü ve istekleri saniyelerce bekletti.
  // Proxy varken Next.js varsayılan olarak 10 MB'tan sonrasını keser; en büyük yüklememiz 50 MB'lık oyun paketi.
  experimental: { turbopackFileSystemCacheForDev: false, proxyClientMaxBodySize: '52mb' },
}
export default config
