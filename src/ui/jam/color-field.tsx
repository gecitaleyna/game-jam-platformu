'use client'

import { useContext, useId, useState } from 'react'
import { FormContext, KeepAfterReset } from '../form'

/** Tarayıcının renk seçicisi "boş" olamaz; renk seçilene kadar sunucuya boş değer gider. */
export function ColorField({ name, label, initial }: { name: string; label: string; initial: string }) {
  const [value, setValue] = useState(initial)
  const id = useId()
  const error = useContext(FormContext).fields?.[name]
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input type="hidden" name={name} value={value} />
      <KeepAfterReset>
        <div className="colorpick">
          <input id={id} type="color" value={value || '#c9b8c0'} data-empty={!value || undefined} onChange={(e) => setValue(e.target.value)} aria-invalid={error ? true : undefined} />
          <span className="num">{value || 'Seçilmedi'}</span>
          {value && <button type="button" className="btn ghost sm" onClick={() => setValue('')}>Temizle</button>}
        </div>
      </KeepAfterReset>
      {error && <span className="err">{error}</span>}
    </div>
  )
}
