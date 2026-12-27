import type { Metadata } from 'next'
import Link from 'next/link'
import { reportMinutesAction } from '@/modules/camp/actions'
import { listOwnEarnings } from '@/modules/camp/pay'
import { EARNING_LABEL, EARNING_TONE, TEACHING_LABEL } from '@/modules/camp/schema'
import { requirePageUser } from '@/server/session'
import { ActionForm, Field, Submit } from '@/ui/form'
import { dayTime, dayYear, duration, lira } from '@/ui/format'

export const metadata: Metadata = { title: 'Hakedişim' }

export default async function OwnPay() {
  const user = await requirePageUser()
  const rows = await listOwnEarnings(user.id)
  const fixed = rows.filter((r) => r.earning?.amountKurus != null)
  const sum = (list: typeof rows) => list.reduce((n, r) => n + r.earning!.amountKurus!, 0)
  const now = new Date()
  return (
    <>
      <h1>Hakedişim</h1>
      <section className="card"><dl className="facts">
        <div><dt>Onaylanan süre</dt><dd style={{ fontSize: 22 }}>{duration(fixed.reduce((n, r) => n + r.earning!.approvedMinutes!, 0))}</dd></div>
        <div><dt>Toplam hakediş</dt><dd className="num" style={{ fontSize: 22 }}>{lira(sum(fixed))}</dd></div>
        <div><dt>Ödenen</dt><dd className="num" style={{ fontSize: 22 }}>{lira(sum(fixed.filter((r) => r.earning!.status === 'PAID')))}</dd></div>
      </dl></section>
      {rows.length === 0 && <div className="card empty"><h2>Henüz eğitimin yok</h2><p className="soft">Bir eğitime atanınca süre ve ücret bilgin burada görünür.</p></div>}
      {rows.map(({ id, role, training: t, planned, rate, earning: e }) => (
        <section className="card stack" key={id}>
          <div className="row between"><div><h2><Link href={`/panel/egitim/${t.eventId}/${t.id}`}>{t.title}</Link></h2><span className="soft small">{t.event.name}, {dayTime(t.startsAt)}</span></div><span className={`tag ${e ? EARNING_TONE[e.status] : ''}`}>{e ? EARNING_LABEL[e.status] : t.endsAt < now ? 'Süreni bildir' : 'Eğitim bitmedi'}</span></div>
          <dl className="facts">
            <div><dt>Görev</dt><dd>{TEACHING_LABEL[role]}</dd></div><div><dt>Planlanan</dt><dd>{duration(planned)}</dd></div>
            {e && <div><dt>{e.approvedMinutes != null ? 'Onaylanan' : 'Bildirdiğin'}</dt><dd>{duration(e.approvedMinutes ?? e.actualMinutes)}</dd></div>}
            <div><dt>Saatlik ücret</dt><dd className="num">{e?.hourlyKurus != null ? lira(e.hourlyKurus) : rate === null ? 'Belirlenmedi' : lira(rate)}</dd></div>
            {e?.amountKurus != null && <div><dt>Hakediş</dt><dd className="num">{lira(e.amountKurus)}</dd></div>}
            {e?.paidAt && <div><dt>Ödeme</dt><dd>{dayYear(e.paidAt)}{e.paymentNote && `, ${e.paymentNote}`}</dd></div>}
          </dl>
          {e?.corrections.map((c) => <p key={c.id} className="thread small">{dayTime(c.createdAt)} düzeltmesi: {duration(c.beforeMinutes)} yerine {duration(c.afterMinutes)}, {lira(c.beforeAmount)} yerine {lira(c.afterAmount)}. {c.reason}</p>)}
          {t.endsAt < now && (!e || e.status === 'PENDING') && <ActionForm action={reportMinutesAction}><input type="hidden" name="staffId" value={id} /><div className="row" style={{ alignItems: 'flex-end' }}><Field name="minutes" label="Gerçekleşen süre (dakika)" type="number" min={1} defaultValue={String(e?.actualMinutes ?? planned)} /><Submit className="btn leaf sm">{e ? 'Süreyi güncelle' : 'Süreyi bildir'}</Submit></div></ActionForm>}
        </section>
      ))}
    </>
  )
}
