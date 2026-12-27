'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useRef, type RefObject } from 'react'

/** Telefonda sekmeler yana kayar; açık olan sekme hep görünür kalsın. */
export function useCurrentInView(nav: RefObject<HTMLElement | null>, path: string) {
  useEffect(() => {
    const bar = nav.current
    const open = bar?.querySelector<HTMLElement>('[aria-current]')
    if (bar && open) bar.scrollLeft += open.getBoundingClientRect().left - bar.getBoundingClientRect().left - (bar.clientWidth - open.offsetWidth) / 2
  }, [nav, path])
}

export function Tabs({ label, items }: { label: string; items: { href: string; label: string }[] }) {
  const path = usePathname()
  const nav = useRef<HTMLElement>(null)
  useCurrentInView(nav, path)
  return <nav ref={nav} className="tabs" aria-label={label}>{items.map((i) => <Link key={i.href} href={i.href} aria-current={path === i.href ? 'page' : undefined}>{i.label}</Link>)}</nav>
}
