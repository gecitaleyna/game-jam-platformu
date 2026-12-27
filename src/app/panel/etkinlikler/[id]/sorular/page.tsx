import type { Metadata } from 'next'
import { updateFaqsAction } from '@/modules/event/actions'
import { ActionForm, Submit } from '@/ui/form'
import { ListEditor } from '@/ui/list-editor'
import { loadEvent, type Params } from '../data'

export const metadata: Metadata = { title: 'Sık sorulan sorular' }

export default async function Faqs({ params }: Params) {
  const e = await loadEvent((await params).id)
  return (
    <section className="card stack"><h2>Sık sorulan sorular</h2>
      <ActionForm action={updateFaqsAction}>
        <input type="hidden" name="eventId" value={e.id} />
        <ListEditor itemLabel="Soru" addLabel="Soru ekle" blank={{ question: '', answer: '' }} initial={e.faqs.map(({ question, answer }) => ({ question, answer }))} columns={[{ key: 'question', label: 'Soru', type: 'text' }, { key: 'answer', label: 'Yanıt', type: 'textarea' }]} />
        {e.status !== 'ARCHIVED' && <div><Submit>Soruları kaydet</Submit></div>}
      </ActionForm>
    </section>
  )
}
