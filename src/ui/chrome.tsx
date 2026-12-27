import Link from 'next/link'
import { cookies } from 'next/headers'
import type { ReactNode } from 'react'
import { currentSession } from '@/server/session'
import { GardenView, Seedling } from './art'
import { ThemeToggle, type ThemeChoice } from './theme-toggle'

export const Brand = () => (
  <Link href="/" className="brand" aria-label="Game Jam, ana sayfa"><Seedling /><span>Game Jam</span></Link>
)

export async function ThemePicker() {
  const value = (await cookies()).get('tema')?.value
  const choice: ThemeChoice = value === 'light' || value === 'dark' ? value : 'system'
  return <ThemeToggle initial={choice} />
}

export async function AccountLink({ className }: { className?: string }) {
  return (await currentSession()) ? <Link className={className} href="/panel">Panelim</Link> : <Link className={className} href="/giris">Giriş yap</Link>
}

export async function SiteHeader({ applyHref }: { applyHref?: string }) {
  return (
    <header className="top">
      <Brand />
      <Link href="/etkinlikler">Etkinlikler</Link>
      <AccountLink />
      <ThemePicker />
      {applyHref && <Link href={applyHref} className="btn">Başvur</Link>}
    </header>
  )
}

export function AuthLayout({ title, intro, children }: { title: string; intro?: ReactNode; children: ReactNode }) {
  return (
    <div className="auth">
      <div className="view"><GardenView /><Brand /></div>
      <main id="icerik"><div className="stack wide"><div className="stack tight"><h1>{title}</h1>{intro && <p className="soft">{intro}</p>}</div>{children}</div></main>
    </div>
  )
}

export function Pager({ page, pages, href }: { page: number; pages: number; href: (page: number) => string }) {
  if (pages < 2) return null
  return (
    <nav className="row between" aria-label="Sayfalar">
      {page > 1 ? <Link className="btn ghost sm" href={href(page - 1)}>Önceki</Link> : <span />}
      <span className="num">Sayfa {page} / {pages}</span>
      {page < pages ? <Link className="btn ghost sm" href={href(page + 1)}>Sonraki</Link> : <span />}
    </nav>
  )
}
