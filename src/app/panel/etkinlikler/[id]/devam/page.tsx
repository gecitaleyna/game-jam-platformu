import type { Metadata } from 'next'
import { updateRulesAction } from '@/modules/camp/actions'
import { ActionForm, Check, Field, Submit } from '@/ui/form'
import { loadEvent, type Params } from '../data'

export const metadata: Metadata = { title: 'Devam koşulu' }

export default async function Rules({ params }: Params) {
  const e = await loadEvent((await params).id)
  return (
    <section className="card stack"><h2>Devam koşulu</h2><p className="soft">Değişiklik, bütün katılımcıların oranını hemen yeniden hesaplar.</p>
      <ActionForm action={updateRulesAction}><input type="hidden" name="eventId" value={e.id} />
        <div className="grid2">
          <Field name="attendanceThreshold" label="En düşük devam oranı (%)" type="number" min={0} max={100} defaultValue={String(e.attendanceThreshold)} />
          <Field name="lateAfterMinutes" label="Kaç dakikadan sonra geç sayılsın?" type="number" min={0} max={240} defaultValue={String(e.lateAfterMinutes)} />
          <Field name="lateCredit" label="Geç katılım yüzde kaç sayılsın?" type="number" min={0} max={100} defaultValue={String(e.lateCredit)} />
        </div>
        <Check name="excusedIgnored" label="Mazeretli eğitimi orana katma" defaultChecked={e.excusedIgnored} />
        {e.status !== 'ARCHIVED' && <div><Submit>Koşulu kaydet</Submit></div>}
      </ActionForm>
    </section>
  )
}
