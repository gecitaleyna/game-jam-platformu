'use client'

import { useContext } from 'react'
import { FormContext } from './form'

/** Varsayılan 0-10 puan. Radyo düğmeleri olduğu için ok tuşlarıyla da seçilir. */
export function ScoreInput({ name, label, help, weight, value, min = 0, max = 10 }: { name: string; label: string; help: string | null; weight: number; value?: number; min?: number; max?: number }) {
  const { fields, values } = useContext(FormContext)
  const current = values?.[name] ?? (value === undefined ? undefined : String(value))
  const error = fields?.[name]
  return (
    <fieldset aria-describedby={error ? `${name}-e` : undefined}>
      <legend>{label} <span className="soft small">%{weight}</span></legend>
      {help && <p className="soft small">{help}</p>}
      <div className="score num" key={current}>{Array.from({ length: max - min + 1 }, (_, i) => min + i).map((n) => <label key={n}><input type="radio" name={name} value={n} defaultChecked={current === String(n)} aria-label={`${label}: ${n} puan`} />{n}</label>)}</div>
      {error && <div className="field" style={{ marginTop: 6 }}><span className="err" id={`${name}-e`}>{error}</span></div>}
    </fieldset>
  )
}
