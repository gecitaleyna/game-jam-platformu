import type { Metadata } from 'next'
import { Baloo_2, Figtree, Space_Grotesk, Unbounded } from 'next/font/google'
import { cookies, headers } from 'next/headers'
import type { ReactNode } from 'react'
import './globals.css'

const display = Unbounded({ subsets: ['latin', 'latin-ext'], weight: ['800'], variable: '--font-display' })
const body = Figtree({ subsets: ['latin', 'latin-ext'], variable: '--font-body' })

// Yalnızca bu yazı tipini seçen etkinliğin sayfasında indirilir.
const baloo = Baloo_2({ subsets: ['latin', 'latin-ext'], weight: ['800'], variable: '--font-baloo', preload: false })
const grotesk = Space_Grotesk({ subsets: ['latin', 'latin-ext'], weight: ['700'], variable: '--font-grotesk', preload: false })

export const metadata: Metadata = {
  title: { default: 'Oyun Geliştirme Kampı ve Game Jam', template: '%s | Game Jam' },
  description: 'Balıkesir Üniversitesi Oyun Geliştirme Kampı ve Game Jam yönetim platformu.',
}

/** "Cihaza uy" seçiliyse tema ilk boyamadan önce belirlenir. */
const SYSTEM_THEME = `document.documentElement.dataset.theme=matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'`

export default async function RootLayout({ children }: { children: ReactNode }) {
  const chosen = (await cookies()).get('tema')?.value
  const fixed = chosen === 'light' || chosen === 'dark' ? chosen : undefined
  const nonce = (await headers()).get('x-nonce') ?? undefined
  return (
    <html lang="tr" data-theme={fixed ?? 'light'} suppressHydrationWarning className={`${display.variable} ${body.variable} ${baloo.variable} ${grotesk.variable}`}>
      <body>
        {!fixed && <script nonce={nonce} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: SYSTEM_THEME }} />}
        <a className="skip" href="#icerik">İçeriğe geç</a>
        {children}
      </body>
    </html>
  )
}
