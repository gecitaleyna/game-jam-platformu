import type { Metadata } from 'next'
import { remindInputsAction, saveInputTypesAction } from '@/modules/jam/actions'
import { getInputStatus, inputsDueAt, inputsOpen } from '@/modules/jam/inputs'
import { INPUT_KIND_LABEL } from '@/modules/jam/schema'
import { db } from '@/server/db'
import { requirePageUser } from '@/server/session'
import { ActionForm, Field, Submit } from '@/ui/form'
import { dayTime, localInput } from '@/ui/format'
import { ListEditor } from '@/ui/list-editor'
import { loadEvent, type Params } from '../data'

export const metadata: Metadata = { title: 'Yaratıcı girdiler' }

export default async function Inputs({ params }: Params) {
  const e = await loadEvent((await params).id)
  const [types, status] = await Promise.all([db.inputType.findMany({ where: { eventId: e.id }, orderBy: { position: 'asc' } }), getInputStatus(await requirePageUser(), e.id)])
  const { total, people } = status!
  const missing = people.filter((p) => p.done < total)
  return (
    <>
      <section className="card stack"><h2>İstenecek girdiler</h2><p className="soft">Katılımcılar bunları son tarihe kadar doldurur. İçerikleri takımlar açıklanınca yalnızca kendi takımları görür.</p>
        <ActionForm action={saveInputTypesAction}><input type="hidden" name="eventId" value={e.id} />
          <ListEditor key={types.map((t) => t.id).join()} itemLabel="Girdi" addLabel="Girdi ekle" blank={{ kind: 'WORD', label: '', count: 1 }} initial={types.map(({ id, kind, label, count }) => ({ id, kind, label, count }))}
            columns={[{ key: 'label', label: 'Ad', type: 'text', span: 3 }, { key: 'kind', label: 'Tür', type: 'select', span: 2, options: Object.entries(INPUT_KIND_LABEL).map(([value, label]) => ({ value, label })) }, { key: 'count', label: 'Kaç tane', type: 'number', span: 1 }]} />
          <Field name="inputsDue" label="Son tarih" optional type="datetime-local" defaultValue={e.inputsDue ? localInput(e.inputsDue) : ''} help={`Boş bırakırsan kampın bitişi geçerli olur: ${dayTime(e.campEnds)}`} />
          {e.status !== 'ARCHIVED' && <div><Submit>Girdileri kaydet</Submit></div>}
        </ActionForm>
      </section>
      <section className="card stack"><div className="row between"><h2>Eksik takibi</h2><span className={`tag ${missing.length ? 'warn' : 'ok'}`}>{people.length ? (missing.length ? `${missing.length} kişinin eksiği var` : 'Herkes tamamladı') : 'Katılımcı yok'}</span></div>
        {people.length > 0 && total > 0 && <div className="scroll"><table className="cardtable"><thead><tr><th>Katılımcı</th><th>Doldurduğu</th></tr></thead><tbody>{[...missing, ...people.filter((p) => p.done >= total)].map((p) => <tr key={p.id}><td>{p.name}</td><td><span className={`tag num ${p.done >= total ? 'ok' : 'warn'}`}>{p.done} / {total}</span></td></tr>)}</tbody></table></div>}
        {missing.length > 0 && inputsOpen(e) && <ActionForm action={remindInputsAction}><input type="hidden" name="eventId" value={e.id} /><p className="soft small">Son 24 saate girilince hatırlatma kendiliğinden de gider. Son tarih: {dayTime(inputsDueAt(e))}</p><div><Submit className="btn ghost">Eksiği olanlara hatırlat</Submit></div></ActionForm>}
      </section>
    </>
  )
}
