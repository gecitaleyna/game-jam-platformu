'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'

export type NavItem = { href: string; label: string; count?: number; countLabel?: string; also?: string }

export function SideNav({ items }: { items: NavItem[] }) {
  const path = usePathname()
  return (
    <nav aria-label="Panel">
      {items.map(({ href, label, count, countLabel = 'bekleyen', also }) => {
        const active = href === '/panel' ? path === href : path.startsWith(href) || (!!also && path.startsWith(also))
        return <Link key={href} href={href} aria-current={active ? 'page' : undefined}>{label}{count ? <span className="tag warn num" aria-label={`${count} ${countLabel}`}>{count}</span> : null}</Link>
      })}
    </nav>
  )
}
