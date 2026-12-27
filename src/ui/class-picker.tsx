'use client'

import { useState } from 'react'
import { KeepAfterReset } from './form'

export function ClassPicker({ initial }: { initial: number[] }) {
  const [chosen, setChosen] = useState(new Set(initial))
  return (
    <fieldset>
      <legend>Öncelikli sınıflar</legend>
      <input type="hidden" name="priorityClasses" value={[...chosen].sort().join(',')} />
      <div className="row"><KeepAfterReset>{[1, 2, 3, 4, 5, 6].map((n) => <label className="check" key={n}><input type="checkbox" checked={chosen.has(n)} onChange={(e) => setChosen((old) => { const next = new Set(old); if (e.target.checked) next.add(n); else next.delete(n); return next })} />{n > 4 ? `${n}. yıl` : `${n}. sınıf`}</label>)}</KeepAfterReset></div>
    </fieldset>
  )
}
