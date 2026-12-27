import { saveTrainingAction } from '@/modules/camp/actions'
import { TEACHING_LABEL } from '@/modules/camp/schema'
import { ActionForm, Check, Field, Submit } from '../form'
import { decimal, localInput } from '../format'
import { ListEditor } from '../list-editor'

type Member = { role: string; user: { id: string; name: string } }
type Training = { id: string; title: string; description: string; location: string; startsAt: Date; endsAt: Date; mandatory: boolean; staff: { userId: string; role: 'INSTRUCTOR' | 'ASSISTANT'; hourlyKurus: number | null }[] }

export const teamOptions = (team: Member[]) =>
  team.flatMap((m) => (m.role === 'INSTRUCTOR' || m.role === 'ASSISTANT' ? [{ value: `${m.role}:${m.user.id}`, label: `${m.user.name}, ${TEACHING_LABEL[m.role].toLocaleLowerCase('tr')}` }] : []))

export function TrainingForm({ event, team, training: t }: { event: { id: string; campStarts: Date; campEnds: Date }; team: Member[]; training?: Training }) {
  const start = t?.startsAt ?? new Date(Math.max(+event.campStarts, Math.min(+event.campEnds, Date.now())))
  return (
    <ActionForm action={saveTrainingAction} className="stack wide">
      <input type="hidden" name="eventId" value={event.id} /><input type="hidden" name="trainingId" value={t?.id ?? ''} />
      <section className="card stack"><h2>Eğitim</h2>
        <Field name="title" label="Başlık" defaultValue={t?.title} maxLength={120} />
        <Field name="description" label="Açıklama" rows={4} defaultValue={t?.description} />
        <div className="grid2">
          <Field name="startsAt" label="Başlangıç" type="datetime-local" defaultValue={localInput(start)} />
          <Field name="endsAt" label="Bitiş" type="datetime-local" defaultValue={localInput(t?.endsAt ?? new Date(+start + 2 * 3_600_000))} />
          <Field name="location" label="Yer" defaultValue={t?.location} placeholder="Bilgisayar Lab 1" />
        </div>
        <Check name="mandatory" label="Zorunlu. Devam oranına katılır." defaultChecked={t?.mandatory ?? true} />
      </section>
      <section className="card stack"><h2>Eğitmenler</h2>
        {team.length === 0 && <p className="notice">Etkinliğin ekibinde henüz eğitmen yok. Önce etkinlik ayarlarındaki Ekip sekmesinden ekle.</p>}
        <ListEditor itemLabel="Eğitmen" addLabel="Eğitmen ekle" blank={{ kisi: '', ucret: '' }} initial={(t?.staff ?? []).map((s) => ({ kisi: `${s.role}:${s.userId}`, ucret: s.hourlyKurus === null ? '' : decimal(s.hourlyKurus / 100) }))}
          columns={[{ key: 'kisi', label: 'Kişi ve görev', type: 'select', span: 4, options: [{ value: '', label: 'Seç' }, ...teamOptions(team)] }, { key: 'ucret', label: 'Bu eğitime özel saatlik ücret', type: 'text', span: 2, help: 'TL. Boşsa tarife geçerli.' }]} />
      </section>
      <div className="row between"><Check name="bildir" label="Saat veya yer değişirse katılımcılara e-posta gönder" defaultChecked /><Submit>{t ? 'Değişiklikleri kaydet' : 'Eğitimi ekle'}</Submit></div>
    </ActionForm>
  )
}
