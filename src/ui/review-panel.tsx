import { placeAction, saveReviewAction } from '@/modules/selection/actions'
import { getReviewPanel } from '@/modules/selection/queries'
import { OUTCOME_LABEL } from '@/modules/selection/schema'
import { ActionForm, Field, Submit } from './form'
import { points } from './format'
import { ScoreInput } from './score-input'

type Props = { userId: string; application: { id: string; eventId: string; userId: string }; event: { selectionPublishedAt: Date | null; applicationCloses: Date; status: string } }

export async function ReviewPanel({ userId, application, event }: Props) {
  const p = await getReviewPanel(userId, application)
  const open = !event.selectionPublishedAt && event.status === 'PUBLISHED' && application.userId !== userId
  return (
    <>
      <section className="card stack">
        <div className="row between"><h2>Puanlama</h2><div className="row">{p.previouslyRejected && <span className="tag warn">Önceki yıl kabul edilmemişti</span>}{p.selection && <span className="tag">{OUTCOME_LABEL[p.selection.outcome]}, {points(p.selection.score)} puan</span>}</div></div>
        {open ? (
          <ActionForm action={saveReviewAction}>
            <input type="hidden" name="applicationId" value={application.id} />
            {p.criteria.map((c) => <ScoreInput key={c.id} name={`puan_${c.id}`} label={c.label} help={c.help} weight={c.weight} value={p.mine?.scores.find((s) => s.criterionId === c.id)?.value} />)}
            <Field name="note" label="Özel not" rows={3} optional defaultValue={p.mine?.note ?? ''} help="Yalnızca organizatörler görür, aday göremez." />
            <div><Submit className="btn leaf">{p.mine ? 'Puanı güncelle' : 'Puanı kaydet'}</Submit></div>
          </ActionForm>
        ) : <p className="soft">{application.userId === userId ? 'Kendi başvurunu puanlayamazsın.' : 'Puanlama kapandı.'}</p>}
        {p.others ? p.others.map((o) => <div key={o.id} className="notice"><div className="row between"><span>{o.name}</span><b className="num">{points(o.total)} / 100</b></div>{o.note && <p style={{ fontWeight: 400, marginTop: 4 }}>{o.note}</p>}</div>)
        : p.othersCount > 0 && <p className="soft">{p.othersCount} organizatör puan verdi. Kendi puanını kaydedince görebilirsin.</p>}
      </section>
      {open && event.applicationCloses <= new Date() && (
        <section className="card stack"><h2>Elle yerleştir</h2>
          <p className="soft">Puan sırasından bağımsız karar vermek için kullan. Gerekçen kayda geçer ve liste yenilense de karar korunur.</p>
          {p.selection?.manual && <p className="notice">{OUTCOME_LABEL[p.selection.outcome]}: “{p.selection.reason}” ({p.selection.decidedBy?.name})</p>}
          <ActionForm action={placeAction}>
            <input type="hidden" name="applicationId" value={application.id} />
            <div className="grid2"><Field name="outcome" label="Liste" options={Object.entries(OUTCOME_LABEL).map(([value, label]) => ({ value, label }))} defaultValue={p.selection?.manual ? p.selection.outcome : ''} /><Field name="reason" label="Gerekçe" /></div>
            <div><Submit className="btn ghost">Yerleştir</Submit></div>
          </ActionForm>
        </section>
      )}
    </>
  )
}
