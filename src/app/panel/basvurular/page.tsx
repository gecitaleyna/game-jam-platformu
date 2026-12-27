import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { CATEGORY_LABEL } from '@/modules/application/schema'
import { listApplications, listFilterSchema } from '@/modules/application/queries'
import { eventScope } from '@/server/permissions'
import { requirePageUser } from '@/server/session'
import { Seedling } from '@/ui/art'
import { Pager } from '@/ui/chrome'
import { Field } from '@/ui/form'
import { dayTime, decimal } from '@/ui/format'

export const metadata: Metadata = { title: 'Başvurular' }

export default async function Applications({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requirePageUser()
  if (eventScope(user.roles, 'application:read').length === 0) notFound()
  const filter = listFilterSchema.parse(await searchParams)
  const { rows, total, pages, events } = await listApplications(user.roles, filter)
  const href = (sayfa: number) => `?${new URLSearchParams(Object.entries({ ...filter, sayfa }).flatMap(([k, v]) => (v === undefined ? [] : [[k, String(v)]])))}`
  return (
    <>
      <div className="row between"><h1>Başvurular</h1><span className="soft num">{total} kayıt</span></div>
      <form className="card stack" method="get" key={JSON.stringify(filter)}>
        <div className="filters">
          <Field name="q" label="Ad veya öğrenci no" type="search" defaultValue={filter.q} optional={false} />
          <Field name="kategori" label="Kategori" emptyLabel="Tümü" options={Object.entries(CATEGORY_LABEL).map(([value, label]) => ({ value, label }))} defaultValue={filter.kategori} />
          <Field name="sinif" label="Sınıf" emptyLabel="Tümü" options={[1, 2, 3, 4, 5, 6].map((n) => ({ value: String(n), label: n > 4 ? `${n}. yıl` : `${n}. sınıf` }))} defaultValue={filter.sinif?.toString()} />
          <Field name="ortalama" label="En az ortalama" type="number" min={0} max={4} step={0.1} defaultValue={filter.ortalama?.toString()} />
          <Field name="sirala" label="Sıralama" options={[{ value: 'yeni', label: 'En yeni' }, { value: 'ortalama', label: 'Ortalama' }, { value: 'ad', label: 'Ad' }]} defaultValue={filter.sirala} />
        </div>
        <div className="row between">
          <div className="row">
            {events.length > 1 && <Field name="etkinlik" label="Etkinlik" emptyLabel="Tümü" options={events.map((e) => ({ value: e.id, label: e.name }))} defaultValue={filter.etkinlik} />}
            <label className="row"><input type="checkbox" name="talep" value="1" defaultChecked={!!filter.talep} style={{ width: 20, minHeight: 20, accentColor: 'var(--accent)' }} />Yalnızca düzeltme bekleyenler</label>
          </div>
          <div className="row"><Link className="btn ghost sm" href="/panel/basvurular">Temizle</Link><button className="btn leaf sm">Uygula</button></div>
        </div>
      </form>
      <section className="card">
        {rows.length === 0 ? (
          <div className="empty"><Seedling /><h2>Bu filtreye uyan başvuru yok</h2><p className="soft">Filtreleri genişletmeyi dene.</p></div>
        ) : (
          <div className="scroll">
            <table className="cardtable">
              <thead><tr><th>Aday</th><th>Bölüm</th><th>Sınıf</th><th>Ortalama</th><th>Kategori</th><th>Durum</th><th><span className="sr">İşlem</span></th></tr></thead>
              <tbody>
                {rows.map((a) => (
                  <tr key={a.id}>
                    <td><b>{a.fullName ?? 'Bilgileri silindi'}</b><br /><span className="soft small num">{a.studentNo}</span></td>
                    <td>{a.department?.name}</td><td className="nowrap">{a.classYear}. sınıf</td><td className="num"><b>{decimal(a.gpa)}</b></td><td>{a.category && CATEGORY_LABEL[a.category]}</td>
                    <td>{a.corrections.length ? <span className="tag warn">Düzeltme istiyor</span> : a.status === 'CORRECTION' ? <span className="tag">Düzeltmede</span> : <span className="tag ok">Kilitli</span>}</td>
                    <td><Link className="btn ghost sm" href={`/panel/basvurular/${a.id}`} aria-label={`İncele: ${a.fullName}, ${a.submittedAt ? dayTime(a.submittedAt) : ''}`}>İncele</Link></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <Pager page={filter.sayfa} pages={pages} href={href} />
    </>
  )
}
