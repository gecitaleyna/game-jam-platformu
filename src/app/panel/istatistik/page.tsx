import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { PARTS, reportFilterSchema, type PartId, type Table } from '@/modules/report/schema'
import { getPart, reportScope } from '@/modules/report/stats'
import { db } from '@/server/db'
import { requirePageUser } from '@/server/session'
import { cellText, shortText } from '@/ui/report/cell'
import { Chart } from '@/ui/report/chart'

export const metadata: Metadata = { title: 'İstatistikler' }

const DataTable = ({ t }: { t: Table }) => (
  <div className="scroll"><table className="data"><thead><tr>{t.columns.map((c) => <th key={c.label} className={c.type === 'text' ? '' : 'n'}>{c.label}</th>)}</tr></thead>
    <tbody>{t.rows.map((r, i) => <tr key={i}>{r.map((v, k) => <td key={k} className={t.columns[k]!.type === 'text' ? '' : 'n'}>{cellText(v, t.columns[k]!.type)}</td>)}</tr>)}</tbody>
    {t.total && t.rows.length > 1 && <tfoot><tr>{t.total.map((v, k) => <td key={k} className={t.columns[k]!.type === 'text' ? '' : 'n'}>{cellText(v, t.columns[k]!.type)}</td>)}</tr></tfoot>}
  </table></div>
)

export default async function Statistics({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const user = await requirePageUser()
  const f = reportFilterSchema.parse(await searchParams)
  const scope = await reportScope(user, f)
  if (!scope) notFound()
  const [part, faculties] = await Promise.all([getPart(user, scope.events, f.bolum, f), f.bolum === 'basvuru' ? db.faculty.findMany({ orderBy: { name: 'asc' }, select: { id: true, name: true } }) : []])
  const href = (o: Partial<Record<keyof typeof f | 'bicim', string>>, base = '/panel/istatistik') => `${base}?${new URLSearchParams(Object.entries({ ...f, ...o }).flatMap(([k, v]) => (v ? [[k, String(v)]] : [])))}`
  const years = f.bolum === 'yillar'
  const active = f.etkinlik || f.yil || (f.bolum === 'basvuru' && (f.alan || f.fakulte))
  const tables = part.tables.filter((t) => t.rows.length)
  // Dar kartlar ikişer dizilir; eşi olmayan kart satırı tek başına doldurur.
  const wide = new Set(tables.filter((t) => !t.chart || t.chart.kind === 'multiples' || t.chart.kind === 'stack' || t.rows.length > 8).map((t) => t.id))
  for (let i = 0; i < tables.length; i++) if (!wide.has(tables[i]!.id)) { const next = tables[i + 1]; if (next && !wide.has(next.id)) i++; else wide.add(tables[i]!.id) }
  return (
    <>
      <div className="row between"><h1>İstatistikler</h1><div className="row"><a className="btn ghost sm" href={href({ bicim: 'xlsx' }, '/api/istatistik')}>Excel, tüm bölümler</a><a className="btn ghost sm" href={href({ bicim: 'csv' }, '/api/istatistik')}>CSV</a><a className="btn ghost sm" href={href({ bicim: 'pdf' }, '/api/istatistik')}>PDF</a></div></div>
      <nav className="groups" aria-label="İstatistik bölümleri">{(Object.entries(PARTS) as [PartId, string][]).map(([id, label]) => <Link key={id} href={href({ bolum: id })} className={id === f.bolum ? 'on' : ''} aria-current={id === f.bolum ? 'page' : undefined}>{label}</Link>)}</nav>
      {!years && (
        <form action="/panel/istatistik" className="postfilters" key={JSON.stringify(f)}>
          <input type="hidden" name="bolum" value={f.bolum} />
          <div className="field grow"><label htmlFor="i-etkinlik">Etkinlik</label><select id="i-etkinlik" name="etkinlik" defaultValue={f.etkinlik ?? ''}><option value="">Bütün etkinlikler</option>{scope.all.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}</select></div>
          <div className="field"><label htmlFor="i-yil">Yıl</label><select id="i-yil" name="yil" defaultValue={f.yil ?? ''}><option value="">Bütün yıllar</option>{scope.years.map((y) => <option key={y}>{y}</option>)}</select></div>
          {f.bolum === 'basvuru' && <><div className="field"><label htmlFor="i-alan">Alan</label><select id="i-alan" name="alan" defaultValue={f.alan ?? ''}><option value="">Hepsi</option><option value="PROGRAMMER">Programcı</option><option value="DESIGNER">Tasarımcı</option></select></div>
            <div className="field"><label htmlFor="i-fakulte">Fakülte</label><select id="i-fakulte" name="fakulte" defaultValue={f.fakulte ?? ''}><option value="">Hepsi</option>{faculties.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></div></>}
          <div className="row"><button className="btn">Süz</button>{active && <Link href={`/panel/istatistik?bolum=${f.bolum}`}>Temizle</Link>}</div>
        </form>
      )}
      {tables.length > 0 && part.tiles.length > 0 && <dl className="tiles">{part.tiles.map((t) => <div key={t.label}><dt>{t.label}</dt><dd>{shortText(t.value, t.type)}</dd>{t.note && <dd className="soft small note">{t.note}</dd>}</div>)}</dl>}
      {tables.length ? <div className="viz-grid">{tables.map((t) => (
        <section key={t.id} className={`card stack ${wide.has(t.id) ? 'full' : ''}`} aria-labelledby={`t-${t.id}`}>
          <div><h2 id={`t-${t.id}`}>{t.title}</h2>{t.note && <p className="soft small">{t.note}</p>}</div>
          {t.chart ? <><Chart key={JSON.stringify(f)} table={t} /><details className="viz-table"><summary>Tabloyu göster</summary><DataTable t={t} /></details></> : <DataTable t={t} />}
        </section>
      ))}</div> : <div className="card empty"><h2>Bu seçimde kayıt yok</h2><p className="soft">{active ? 'Süzgeci genişlet ya da başka bir etkinlik seç.' : 'Etkinlik ilerledikçe sayılar burada birikir.'}</p></div>}
    </>
  )
}
