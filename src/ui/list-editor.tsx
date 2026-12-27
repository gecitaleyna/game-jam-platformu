'use client'

import { useContext, useState, type ReactNode } from 'react'
import { FormContext, KeepAfterReset } from './form'

export type Column = { key: string; label: string; type: 'text' | 'textarea' | 'number' | 'select' | 'check'; span?: number; options?: { value: string; label: string }[]; help?: string; showIf?: [key: string, value: string] }
export type Row = Record<string, string | number | boolean | undefined>

const ICON = { up: 'M12 19V5m-6 6 6-6 6 6', down: 'M12 5v14m-6-6 6 6 6-6', remove: 'M6 6l12 12M18 6 6 18' }
const Icon = ({ d }: { d: string }) => <svg viewBox="0 0 24 24" aria-hidden="true"><path d={d} /></svg>

/** Eklenip silinebilen, klavyeyle de sıralanabilen satırlar. Sunucuya tek bir JSON alanı olarak gider. */
export function ListEditor({ name = 'liste', columns, initial, blank, addLabel, itemLabel, sumOf, ordered = true }: { /** Sıralaması anlam taşımayan listede taşıma düğmeleri gösterilmez. */ ordered?: boolean; name?: string; columns: Column[]; initial: Row[]; blank: Row; addLabel: string; itemLabel: string; sumOf?: { key: string; target: number; label: string } }) {
  const { fields } = useContext(FormContext)
  const [rows, setRows] = useState(() => initial.map((row, i) => ({ uid: i, row })))
  const [nextUid, setNextUid] = useState(initial.length)
  const change = (uid: number, key: string, value: string | boolean) => setRows((all) => all.map((r) => (r.uid === uid ? { ...r, row: { ...r.row, [key]: value } } : r)))
  const move = (i: number, by: number) => setRows((all) => { const copy = [...all]; const [item] = copy.splice(i, 1); copy.splice(i + by, 0, item!); return copy })
  const sum = sumOf && rows.reduce((n, r) => n + (Number(r.row[sumOf.key]) || 0), 0)

  return (
    <div className="stack">
      <input type="hidden" name={name} value={JSON.stringify(rows.map((r) => r.row))} />
      <KeepAfterReset>{rows.map(({ uid, row }, i) => (
        <fieldset className="item" key={uid}>
          <div className="row between">
            <legend>{itemLabel} {i + 1}</legend>
            <div className="row">
              {ordered && <><button type="button" className="icon" disabled={i === 0} aria-label={`${itemLabel} ${i + 1}: yukarı taşı`} onClick={() => move(i, -1)}><Icon d={ICON.up} /></button>
              <button type="button" className="icon" disabled={i === rows.length - 1} aria-label={`${itemLabel} ${i + 1}: aşağı taşı`} onClick={() => move(i, 1)}><Icon d={ICON.down} /></button></>}
              <button type="button" className="icon" aria-label={`${itemLabel} ${i + 1}: sil`} onClick={() => setRows((all) => all.filter((r) => r.uid !== uid))}><Icon d={ICON.remove} /></button>
            </div>
          </div>
          <div className="cells">
            {columns.filter((c) => !c.showIf || row[c.showIf[0]] === c.showIf[1]).map((c) => {
              const id = `${name}-${uid}-${c.key}`
              const error = fields?.[`${name}.${i}.${c.key}`]
              const common = { id, 'aria-invalid': error ? true : undefined, 'aria-describedby': error ? `${id}-e` : c.help ? `${id}-h` : undefined }
              const value = String(row[c.key] ?? '')
              const onChange = (e: { target: { value: string } }) => change(uid, c.key, e.target.value)
              let control: ReactNode
              if (c.type === 'check') {
                return <label key={c.key} className="check" style={{ gridColumn: `span ${c.span ?? 6}` }}><input type="checkbox" checked={!!row[c.key]} onChange={(e) => change(uid, c.key, e.target.checked)} />{c.label}</label>
              } else if (c.type === 'select') control = <select {...common} value={value} onChange={onChange}>{c.options!.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
              else if (c.type === 'textarea') control = <textarea {...common} rows={3} value={value} onChange={onChange} />
              else control = <input {...common} type={c.type} inputMode={c.type === 'number' ? 'numeric' : undefined} value={value} onChange={onChange} />
              return (
                <div className="field" key={c.key} style={{ gridColumn: `span ${c.span ?? 6}` }}>
                  <label htmlFor={id}>{c.label}</label>{control}
                  {c.help && <small id={`${id}-h`}>{c.help}</small>}
                  {error && <span className="err" id={`${id}-e`}>{error}</span>}
                </div>
              )
            })}
          </div>
        </fieldset>
      ))}</KeepAfterReset>
      {rows.length === 0 && <p className="soft">Henüz satır yok.</p>}
      <div className="row between">
        <button type="button" className="btn ghost sm" onClick={() => { setRows((all) => [...all, { uid: nextUid, row: { ...blank } }]); setNextUid((n) => n + 1) }}>{addLabel}</button>
        {sumOf && <span className={`tag num ${sum === sumOf.target ? 'ok' : 'warn'}`} aria-live="polite">{sumOf.label}: {sum} / {sumOf.target}</span>}
      </div>
      {fields?.[name] && <div className="field"><span className="err">{fields[name]}</span></div>}
    </div>
  )
}
