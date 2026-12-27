import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { approveAction, correctAction, payAction, reportMinutesAction, saveRatesAction, undoPayAction } from '@/modules/camp/actions'
import { getPayBoard } from '@/modules/camp/pay'
import { EARNING_LABEL, EARNING_TONE, TEACHING_LABEL } from '@/modules/camp/schema'
import { teamOptions } from '@/ui/camp/training-form'
import { ActionForm, Field, Submit } from '@/ui/form'
import { dayTime, dayYear, decimal, duration, lira, localInput } from '@/ui/format'
import { ListEditor } from '@/ui/list-editor'
import { loadManagedCamp, type CampParams } from '../data'

export const metadata: Metadata = { title: 'Hakediş ve maliyet' }

export default async function Pay({ params }: CampParams) {
  const { user, event } = await loadManagedCamp((await params).eventId)
  const board = await getPayBoard(user, event.id)
  if (!board) notFound()
  const { rates, team, rows, people, total, paid } = board
  const open = event.status !== 'ARCHIVED'
  const now = new Date()
  const general = (role: 'INSTRUCTOR' | 'ASSISTANT') => { const r = rates.find((x) => x.role === role && !x.userId); return r ? decimal(r.hourlyKurus / 100) : '' }
  const personal = rates.filter((r) => r.userId)
  // Ekipten ayrılan ama tarifesi duran kişi de listede seçili kalabilsin.
  const options = teamOptions([...team, ...personal.filter((r) => !team.some((m) => m.user.id === r.userId && m.role === r.role)).map((r) => ({ role: r.role, user: { id: r.userId!, name: r.user!.name } }))])
  return (
    <>
      <div className="row between">
        <dl className="facts" style={{ flex: '1 1 420px' }}><div><dt>Toplam maliyet</dt><dd className="num" style={{ fontSize: 24 }}>{lira(total)}</dd></div><div><dt>Ödenen</dt><dd className="num" style={{ fontSize: 24 }}>{lira(paid)}</dd></div><div><dt>Kalan</dt><dd className="num" style={{ fontSize: 24 }}>{lira(total - paid)}</dd></div></dl>
        <a className="btn ghost sm" href={`/api/hakedis/${event.id}`}>Excel için indir (CSV)</a>
      </div>
      {people.length > 0 && (
        <section className="card scroll"><table className="cardtable"><thead><tr><th scope="col">Kişi</th><th scope="col">Onaylanan süre</th><th scope="col">Hakediş</th><th scope="col">Ödenen</th></tr></thead>
          <tbody>{people.map((p) => <tr key={p.id}><td><b>{p.name}</b></td><td>{duration(p.minutes)}</td><td className="num">{lira(p.amount)}</td><td className="num">{lira(p.paid)} <span className="soft mob">ödendi</span></td></tr>)}</tbody></table></section>
      )}
      <section className="card stack"><h2>Eğitim eğitim</h2>
        {rows.length === 0 && <p className="soft">Programda eğitmeni olan bir eğitim yok.</p>}
        <div>{rows.map(({ id, user: person, role, training: t, planned, rate, earning: e }) => {
          const self = person.id === user.id
          const ended = t.endsAt < now
          const hidden = e && <input type="hidden" name="earningId" value={e.id} />
          return (
            <details key={id}>
              <summary><span className="row between" style={{ display: 'inline-flex', width: 'calc(100% - 24px)', fontSize: 16 }}><span>{person.name} <span className="soft small">{t.title}, {dayTime(t.startsAt)}</span></span><span className="row">{e?.amountKurus != null && <span className="num">{lira(e.amountKurus)}</span>}<span className={`tag ${e ? EARNING_TONE[e.status] : ''}`}>{e ? EARNING_LABEL[e.status] : ended ? 'Süre bildirilmedi' : 'Eğitim bitmedi'}</span></span></span></summary>
              <div className="stack" style={{ paddingBottom: 22 }}>
                <dl className="facts">
                  <div><dt>Görev</dt><dd>{TEACHING_LABEL[role]}</dd></div><div><dt>Planlanan</dt><dd>{duration(planned)}</dd></div><div><dt>Gerçekleşen</dt><dd>{e ? duration(e.actualMinutes) : 'Bildirilmedi'}</dd></div>
                  {e?.approvedMinutes != null && <div><dt>Onaylanan</dt><dd>{duration(e.approvedMinutes)}</dd></div>}
                  <div><dt>Saatlik ücret</dt><dd>{e?.hourlyKurus != null ? lira(e.hourlyKurus) : rate === null ? 'Belirlenmedi' : lira(rate)}</dd></div>
                  {e?.paidAt && <div><dt>Ödeme</dt><dd>{dayYear(e.paidAt)}{e.paymentNote && `, ${e.paymentNote}`}</dd></div>}
                </dl>
                {e?.corrections.map((c) => <p key={c.id} className="thread small">{c.actor.name}, {dayTime(c.createdAt)}: {duration(c.beforeMinutes)} ve {lira(c.beforeAmount)} yerine {duration(c.afterMinutes)} ve {lira(c.afterAmount)}. {c.reason}</p>)}
                {open && self && e && <p className="notice">Bu senin hakedişin. Kararı başka bir organizatör vermeli.</p>}
                {open && ended && (!e || (e.status === 'PENDING' && self)) && <ActionForm action={reportMinutesAction}><input type="hidden" name="staffId" value={id} /><div className="row" style={{ alignItems: 'flex-end' }}><Field name="minutes" label="Gerçekleşen süre (dakika)" type="number" min={1} defaultValue={String(e?.actualMinutes ?? planned)} /><Submit className="btn leaf sm">Süreyi bildir</Submit></div></ActionForm>}
                {open && !self && e?.status === 'PENDING' && (rate === null ? <p className="notice warn">Onaylamak için önce aşağıdan saatlik ücret gir.</p> : <ActionForm action={approveAction}>{hidden}<div className="row" style={{ alignItems: 'flex-end' }}><Field name="minutes" label="Onaylanan süre (dakika)" type="number" min={0} defaultValue={String(e.actualMinutes)} /><Submit className="btn sm">Süreyi onayla</Submit></div></ActionForm>)}
                {open && !self && e?.status === 'APPROVED' && (
                  <div className="grid2">
                    <ActionForm action={payAction}>{hidden}<h3>Ödemeyi kaydet</h3><Field name="paidAt" label="Ödeme tarihi" type="date" defaultValue={localInput(now).slice(0, 10)} /><Field name="note" label="Açıklama" optional placeholder="Dekont veya fiş numarası" maxLength={300} /><div><Submit className="btn sm">Ödendi olarak kaydet</Submit></div></ActionForm>
                    <ActionForm action={correctAction}>{hidden}<h3>Düzelt</h3><Field name="minutes" label="Doğru süre (dakika)" type="number" min={0} defaultValue={String(e.approvedMinutes)} /><Field name="hourly" label="Saatlik ücret (TL)" inputMode="decimal" defaultValue={decimal(e.hourlyKurus! / 100)} /><Field name="reason" label="Gerekçe" help="Eski değerlerle birlikte saklanır." maxLength={500} /><div><Submit className="btn ghost sm">Düzeltmeyi kaydet</Submit></div></ActionForm>
                  </div>
                )}
                {open && !self && e?.status === 'PAID' && <ActionForm action={undoPayAction}>{hidden}<Field name="reason" label="Ödemeyi geri alma gerekçesi" maxLength={500} /><div><Submit className="btn ghost sm">Ödemeyi geri al</Submit></div></ActionForm>}
              </div>
            </details>
          )
        })}</div>
      </section>
      <section className="card stack"><h2>Saatlik ücret tarifesi</h2><p className="soft">Kişiye özel ücret genel tarifenin yerine geçer. Değişiklik, onaylanmış hakedişleri etkilemez.</p>
        <ActionForm action={saveRatesAction}><input type="hidden" name="eventId" value={event.id} />
          <div className="grid2"><Field name="INSTRUCTOR" label="Eğitmen, saatlik (TL)" optional inputMode="decimal" defaultValue={general('INSTRUCTOR')} /><Field name="ASSISTANT" label="Yardımcı eğitmen, saatlik (TL)" optional inputMode="decimal" defaultValue={general('ASSISTANT')} /></div>
          <h3>Kişiye özel ücretler</h3>
          <ListEditor itemLabel="Kişi" addLabel="Kişiye özel ücret ekle" blank={{ kisi: '', ucret: '' }} initial={personal.map((r) => ({ kisi: `${r.role}:${r.userId}`, ucret: decimal(r.hourlyKurus / 100) }))} columns={[{ key: 'kisi', label: 'Kişi ve görev', type: 'select', span: 4, options: [{ value: '', label: 'Seç' }, ...options] }, { key: 'ucret', label: 'Saatlik ücret (TL)', type: 'text', span: 2 }]} />
          {open && <div><Submit>Tarifeyi kaydet</Submit></div>}
        </ActionForm>
      </section>
    </>
  )
}
