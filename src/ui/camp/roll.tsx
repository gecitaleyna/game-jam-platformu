'use client'

import { startTransition, useActionState, useState } from 'react'
import { saveAttendanceAction } from '@/modules/camp/actions'
import { ATTENDANCE_LABEL, ATTENDANCE_TONE } from '@/modules/camp/schema'
import type { FormState } from '@/server/action'
import { Field, FormContext, FormMessage } from '../form'

type Status = keyof typeof ATTENDANCE_LABEL
type Row = { id: string; name: string; status: Status | null; note: string }

/** Yoklama listesi. Hata dönünce işaretler kaybolmasın diye form kendiliğinden sıfırlanmaz. */
export function Roll({ trainingId, rows }: { trainingId: string; rows: Row[] }) {
  const [marks, setMarks] = useState<Record<string, Status>>({})
  const [state, run, pending] = useActionState(async (previous: FormState, data: FormData) => {
    const next = await saveAttendanceAction(previous, data)
    if (next.ok) setMarks({})
    return next
  }, {})
  const [q, setQ] = useState('')
  const current = (r: Row) => marks[r.id] ?? r.status
  const changed = rows.filter((r) => marks[r.id] && marks[r.id] !== r.status)
  const needsReason = changed.some((r) => r.status)
  const shown = rows.filter((r) => r.name.toLocaleLowerCase('tr').includes(q.toLocaleLowerCase('tr')))

  return (
    <FormContext value={state}>
      <form className="stack" noValidate onSubmit={(e) => {
        e.preventDefault()
        const data = new FormData()
        data.set('trainingId', trainingId)
        data.set('reason', new FormData(e.currentTarget).get('reason')?.toString() ?? '')
        for (const r of changed) data.set(`durum_${r.id}`, marks[r.id]!)
        startTransition(() => run(data))
      }}>
        <FormMessage state={state} />
        <div className="row between">
          <div className="field" style={{ flex: '1 1 220px' }}><label htmlFor="ara">Listede ara</label><input id="ara" type="search" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          {rows.some((r) => !current(r)) && <button type="button" className="btn ghost sm" style={{ alignSelf: 'end' }} onClick={() => setMarks((m) => ({ ...Object.fromEntries(rows.filter((r) => !r.status).map((r) => [r.id, 'PRESENT' as const])), ...m }))}>Kalan herkes geldi</button>}
        </div>
        <div className="roll">
          {shown.map((r) => (
            <div key={r.id} role="group" aria-label={r.name}>
              <span><b>{r.name}</b>{r.note && <><br /><span className="soft small">{r.note}</span></>}</span>
              <div className="seg">
                {(Object.keys(ATTENDANCE_LABEL) as Status[]).map((s) => <label key={s} className={ATTENDANCE_TONE[s]}><input type="radio" name={`gorunum_${r.id}`} checked={current(r) === s} onChange={() => setMarks((m) => ({ ...m, [r.id]: s }))} />{ATTENDANCE_LABEL[s]}</label>)}
              </div>
            </div>
          ))}
          {shown.length === 0 && <p className="empty">{rows.length ? 'Bu ada uyan kişi yok.' : 'Bu etkinlikte henüz katılımcı yok.'}</p>}
        </div>
        {needsReason && <Field name="reason" label="Değişikliğin gerekçesi" help="Kayıtlı bir yoklamayı değiştiriyorsun. Gerekçe, eski değerle birlikte saklanır." maxLength={300} />}
        <div className="row"><button className="btn" disabled={pending || !changed.length}>{pending ? 'Bekle…' : 'Yoklamayı kaydet'}</button><span className="soft small" aria-live="polite">{changed.length ? `${changed.length} değişiklik kaydedilmedi` : ''}</span></div>
      </form>
    </FormContext>
  )
}
