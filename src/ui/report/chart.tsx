'use client'
import { useRef, useState, type CSSProperties, type FocusEvent, type PointerEvent } from 'react'
import type { Cell, Table } from '@/modules/report/schema'
import { cellText, shortText } from './cell'

const MAX_ROWS = 10
const num = (v: Cell | undefined) => (typeof v === 'number' ? v : 0)
const slot = (i: number) => ({ '--v': `var(--viz-${i + 1})`, '--vi': `var(--viz-${i + 1}-ink)` }) as CSSProperties
/** Eksen hep tam ve yuvarlak sayılarla bölünür: adet grafiğinde 2,5 kişi görünmez. */
const scale = (v: number) => { if (v <= 4) return { top: 4, parts: 4 }; const p = 10 ** Math.floor(Math.log10(v)); const m = [1, 2, 4, 5, 6, 8, 10].find((x) => x * p >= v)!; return { top: m * p, parts: m === 5 || m === 10 || m === 1 ? 5 : m === 6 ? 3 : 4 } }

/** Grafik, altındaki tabloyla aynı satırları çizer. Üzerine gelince ya da klavyeyle odaklanınca satırın bütün değerleri görünür. */
export function Chart({ table }: { table: Table }) {
  const { columns, rows, chart } = table
  const box = useRef<HTMLDivElement>(null)
  const [tip, setTip] = useState<{ row: number; x: number; y: number } | null>(null)
  if (!chart || !rows.length) return null
  const { kind, series } = chart
  const shown = kind === 'bars' ? rows.slice(0, MAX_ROWS) : rows
  const move = (row: number) => (e: PointerEvent) => { const r = box.current!.getBoundingClientRect(); setTip({ row, x: e.clientX - r.left, y: e.clientY - r.top }) }
  const focus = (row: number) => (e: FocusEvent) => { const [r, t] = [box.current!.getBoundingClientRect(), e.currentTarget.getBoundingClientRect()]; setTip({ row, x: t.left - r.left + Math.min(t.width / 2, 260), y: t.top - r.top }) }
  const label = (r: Cell[]) => `${r[0]}: ${series.map((s) => `${columns[s]!.label} ${cellText(r[s]!, columns[s]!.type)}`).join(', ')}`
  const mark = (i: number) => ({ tabIndex: 0, role: 'img', 'aria-label': label(rows[i]!), onPointerMove: move(i), onPointerLeave: () => setTip(null), onFocus: focus(i), onBlur: () => setTip(null) })
  const hovered = tip && rows[tip.row]
  const max = kind === 'stack' ? Math.max(1, ...rows.map((r) => series.reduce((n, s) => n + num(r[s]), 0))) : (chart.max ?? Math.max(1, ...rows.flatMap((r) => series.map((s) => num(r[s])))))
  const width = tip && box.current ? box.current.clientWidth : 0

  return (
    <div className="viz" ref={box}>
      {series.length > 1 && kind !== 'multiples' && <ul className="viz-legend">{series.map((s, i) => <li key={s}><i style={slot(i)} />{columns[s]!.label}</li>)}</ul>}

      {kind === 'bars' && <div className="viz-rows">{shown.map((r, i) => (
        <div className="viz-row" key={i} {...mark(i)}><span className="viz-label">{r[0]}</span>
          <div className="viz-pair">{series.map((s, k) => <div key={s} className={`viz-bar ${series.length > 1 ? 'thin' : ''}`} style={slot(k)}><i style={{ width: `${(num(r[s]) / max) * 100}%` }} /><span>{shortText(r[s]!, columns[s]!.type)}</span></div>)}</div>
        </div>
      ))}{rows.length > MAX_ROWS && <p className="soft small">En yüksek {MAX_ROWS} satır çizildi, {rows.length} satırın tümü tabloda.</p>}</div>}

      {kind === 'stack' && <div className="viz-rows">{shown.map((r, i) => {
        const total = series.reduce((n, s) => n + num(r[s]), 0)
        return (
          <div className="viz-row" key={i} {...mark(i)}><span className="viz-label">{r[0]}</span>
            <div className="viz-stack" style={{ width: `${(total / max) * 100}%` }}>{series.map((s, k) => num(r[s]) > 0 && <i key={s} style={{ ...slot(k), flexGrow: num(r[s]) }}>{num(r[s]) / max > 0.09 ? cellText(r[s]!, columns[s]!.type) : ''}</i>)}</div>
          </div>
        )
      })}</div>}

      {kind === 'columns' && (() => {
        const { top, parts } = scale(max)
        const [s, peak] = [series[0]!, Math.max(...rows.map((r) => num(r[series[0]!])))]
        const few = rows.length <= 8
        // Etiketler toplam yaklaşık 45 harflik yere sığar; fazlası atlanır.
        const step = Math.ceil((rows.length * Math.max(...rows.map((r) => String(r[0]).length))) / 45)
        const first = rows.findIndex((r) => num(r[s]) === peak)
        return (
          <div className="viz-cols" style={slot(0)}>
            <div className="viz-axis" aria-hidden="true">{Array.from({ length: parts + 1 }, (_, i) => <span key={i} style={{ bottom: `${(i / parts) * 100}%` }}>{(top / parts) * i}</span>)}</div>
            <div className="viz-plot">{rows.map((r, i) => <div className="viz-col" key={i} {...mark(i)}><i style={{ height: `${(num(r[s]) / top) * 100}%` }}>{peak > 0 && (few || i === first) && <b>{cellText(r[s]!, columns[s]!.type)}</b>}</i></div>)}</div>
            <div className="viz-x" aria-hidden="true">{rows.map((r, i) => <span key={i}>{i % step === 0 && <em className={few ? '' : 'long'}>{r[0]}</em>}</span>)}</div>
          </div>
        )
      })()}

      {kind === 'multiples' && <div className="viz-multi">{series.map((s) => {
        const top = Math.max(1, ...rows.map((r) => num(r[s])))
        return (
          <figure key={s} style={slot(0)}><figcaption>{columns[s]!.label}</figcaption>
            <div>{rows.map((r, i) => <div className="viz-year" key={i} {...mark(i)} aria-label={`${r[0]}, ${columns[s]!.label}: ${cellText(r[s]!, columns[s]!.type)}`}><b>{shortText(r[s]!, columns[s]!.type)}</b><i style={{ height: `${(num(r[s]) / top) * 96}px` }} /><span>{r[0]}</span></div>)}</div>
          </figure>
        )
      })}</div>}

      {hovered && <div className="viz-tip" style={{ left: Math.max(0, Math.min(tip.x + 14, width - 236)), top: tip.y + 18 }} aria-hidden="true"><b>{hovered[0]}</b><dl>{columns.slice(1).map((c, i) => { const k = series.indexOf(i + 1); return <div key={c.label}><dt>{k >= 0 && kind !== 'multiples' && series.length > 1 && <i style={slot(k)} />}{c.label}</dt><dd>{cellText(hovered[i + 1]!, c.type)}</dd></div> })}</dl></div>}
    </div>
  )
}
