import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { getAttendanceReport } from '@/modules/camp/attendance'
import { ATTENDANCE_LABEL, ATTENDANCE_TONE } from '@/modules/camp/schema'
import { day, dayTime, percent } from '@/ui/format'
import { loadCamp, type CampParams } from '../data'

export const metadata: Metadata = { title: 'Devam' }

export default async function Attendance({ params }: CampParams) {
  const { user, event } = await loadCamp((await params).eventId)
  const report = await getAttendanceReport(user, event.id)
  if (!report) notFound()
  const { trainings, rows, role } = report
  const rule = `Devam koşulu ${percent(event.attendanceThreshold)}. Geç katılım ${percent(event.lateCredit)} sayılır, mazeretli eğitim ${event.excusedIgnored ? 'orana katılmaz' : 'devamsızlık sayılır'}.`
  if (role === 'join') {
    const me = rows[0]!
    return (
      <>
        <section className="card stack">
          {me.rate === null ? <p className="soft">Yoklaması kapanan bir eğitim olunca oranın burada görünür.</p> : <><p style={{ fontSize: 40, fontWeight: 800 }} className="num">{percent(me.rate)}</p><div className="meter" aria-hidden="true"><i style={{ width: `${me.rate}%` }} /></div><p className={`notice ${me.ok ? 'ok' : 'bad'}`}>{me.ok ? 'Devam koşulunu karşılıyorsun.' : `Koşulun altındasın. Bir yanlışlık ya da mazeretin varsa ${event.contactEmail} adresine yaz.`}</p></>}
          <p className="soft small">{rule}</p>
        </section>
        {trainings.length > 0 && <section className="card stack"><h2>Eğitimlerin</h2>{trainings.map((t, i) => { const c = me.cells[i]; return <div key={t.id} className="row between"><span><Link href={`/panel/egitim/${event.id}/${t.id}`}>{t.title}</Link><br /><span className="soft small">{dayTime(t.startsAt)}{!t.mandatory && ', isteğe bağlı'}</span></span>{c ? <span className={`tag ${ATTENDANCE_TONE[c]}`}>{ATTENDANCE_LABEL[c]}</span> : <span className="soft small">Kayıt yok</span>}</div> })}</section>}
      </>
    )
  }
  const below = rows.filter((r) => !r.ok)
  return (
    <>
      <div className="row between"><p>{rule}</p>{role === 'manage' && <a className="btn ghost sm" href={`/api/yoklama/${event.id}`}>Excel için indir (CSV)</a>}</div>
      {trainings.length === 0 ? <div className="card empty"><h2>Kapanan yoklama yok</h2><p className="soft">Bir eğitimin yoklaması kapanınca devam tablosu burada oluşur.</p></div> : (
        <>
          <p className={`notice ${below.length ? 'warn' : 'ok'}`}>{below.length ? `Koşulu karşılamayan ${below.length} kişi var: ${below.slice(0, 8).map((r) => r.name).join(', ')}${below.length > 8 ? ' ve diğerleri' : ''}.` : 'Herkes devam koşulunu karşılıyor.'}</p>
          <section className="card scroll"><table className="matrix">
            <thead><tr><th scope="col">Katılımcı</th><th scope="col">Oran</th>{trainings.map((t) => <th key={t.id} scope="col"><Link href={`/panel/egitim/${event.id}/${t.id}/yoklama`}>{t.title}</Link><br />{day(t.startsAt)}{!t.mandatory && ', isteğe bağlı'}</th>)}</tr></thead>
            <tbody>{[...rows].sort((a, b) => (a.rate ?? 101) - (b.rate ?? 101) || a.name.localeCompare(b.name, 'tr')).map((r) => <tr key={r.id}><td><b>{r.name}</b></td><td>{r.rate === null ? <span className="soft">Yok</span> : <span className={`tag num ${r.ok ? 'ok' : 'bad'}`}>{percent(r.rate)}</span>}</td>{r.cells.map((c, i) => <td key={trainings[i]!.id}>{c && <span className={`tag ${ATTENDANCE_TONE[c]}`}>{ATTENDANCE_LABEL[c]}</span>}</td>)}</tr>)}</tbody>
          </table></section>
        </>
      )}
    </>
  )
}
