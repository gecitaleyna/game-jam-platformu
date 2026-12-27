'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'

/** refresh açıksa süre dolunca sayfa kendini yeniler. Cihazın saati sunucudan ilerideyse birkaç kez dener. */
export function Countdown({ to, done, refresh }: { to: string; done: string; refresh?: boolean }) {
  const [left, setLeft] = useState<number | null>(null)
  const router = useRouter()
  useEffect(() => {
    const tick = () => setLeft(Math.max(0, Math.floor((Date.parse(to) - Date.now()) / 1000)))
    tick()
    const timer = setInterval(tick, 1000)
    return () => clearInterval(timer)
  }, [to])
  const over = left === 0
  useEffect(() => {
    if (!over || !refresh) return
    let tries = 0
    const timer = setInterval(() => { router.refresh(); if (++tries >= 20) clearInterval(timer) }, 3000)
    return () => clearInterval(timer)
  }, [over, refresh, router])
  if (over) return <p className="clock">{done}</p>
  const [d, h, m, s] = left === null ? ['--', '--', '--', '--'] : [Math.floor(left / 86400), Math.floor(left / 3600) % 24, Math.floor(left / 60) % 60, left % 60].map((n) => String(n).padStart(2, '0'))
  return <p className="clock num" role="timer"><b>{d}</b><i>gün</i><b>{h}</b><i>sa</i><b>{m}</b><i>dk</i><b>{s}</b><i>sn</i></p>
}
