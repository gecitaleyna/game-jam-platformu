'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useRef } from 'react'
import { Tabs, useCurrentInView } from './tabs'

export type TabGroup = { label: string; items: { href: string; label: string }[] }

/** Çok sekmeli sayfada iki basamak: önce konu, altında o konunun sayfaları. */
export function GroupTabs({ label, groups }: { label: string; groups: TabGroup[] }) {
  const path = usePathname()
  const nav = useRef<HTMLElement>(null)
  useCurrentInView(nav, path)
  const base = groups[0]!.items[0]!.href
  const active = groups.find((g) => g.items.some((i) => (i.href === base ? path === base : path === i.href || path.startsWith(`${i.href}/`)))) ?? groups[0]!
  return (
    <div className="stack tight">
      <nav ref={nav} className="groups" aria-label={label}>{groups.map((g) => <Link key={g.label} href={g.items[0]!.href} aria-current={g === active ? 'true' : undefined}>{g.label}</Link>)}</nav>
      <Tabs label={active.label} items={active.items} />
    </div>
  )
}
