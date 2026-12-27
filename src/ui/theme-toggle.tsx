'use client'

import { useState } from 'react'

export type ThemeChoice = 'light' | 'dark' | 'system'

const OPTIONS: [ThemeChoice, string][] = [['light', 'Açık'], ['dark', 'Koyu'], ['system', 'Cihaza uy']]
const resolve = (t: ThemeChoice) => (t === 'system' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : t)

/** Tercih çerezde tutulur; sunucu ilk boyamada doğru temayı basar ve sayfa titremez. */
export function ThemeToggle({ initial }: { initial: ThemeChoice }) {
  const [theme, setTheme] = useState(initial)
  return (
    <label className="themepick">
      <span className="sr">Tema</span>
      <select
       
        value={theme}
        onChange={(e) => {
          const next = e.target.value as ThemeChoice
          setTheme(next)
          document.cookie = `tema=${next}; path=/; max-age=31536000; samesite=lax`
          document.documentElement.dataset.theme = resolve(next)
        }}
      >
        {OPTIONS.map(([v, l]) => <option key={v} value={v}>{l} tema</option>)}
      </select>
    </label>
  )
}
