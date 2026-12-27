import type { Metadata } from 'next'
import { updateFieldsAction } from '@/modules/event/actions'
import { ActionForm, Submit } from '@/ui/form'
import { ListEditor } from '@/ui/list-editor'
import { loadEvent, type Params } from '../data'

export const metadata: Metadata = { title: 'Başvuru formu' }

export default async function FormFields({ params }: Params) {
  const e = await loadEvent((await params).id)
  return (
    <section className="card stack"><h2>Ek sorular</h2>
      <p className="soft">Ad, öğrenci numarası, telefon, bölüm, sınıf, ortalama, kategori ve transkript her başvuruda zorunludur. Buradan ek soru sorabilirsin.</p>
      <ActionForm action={updateFieldsAction}>
        <input type="hidden" name="eventId" value={e.id} />
        <ListEditor
          key={e.fields.map((f) => f.id).join()} itemLabel="Soru" addLabel="Soru ekle" blank={{ label: '', help: '', type: 'TEXT', required: false, options: '' }}
          initial={e.fields.map((f) => ({ id: f.id, label: f.label, help: f.help ?? '', type: f.type, required: f.required, options: f.options.join('\n') }))}
          columns={[
            { key: 'label', label: 'Soru', type: 'text', span: 4 },
            { key: 'type', label: 'Yanıt türü', type: 'select', span: 2, options: [{ value: 'TEXT', label: 'Kısa yazı' }, { value: 'TEXTAREA', label: 'Uzun yazı' }, { value: 'URL', label: 'Bağlantı' }, { value: 'SELECT', label: 'Seçenek listesi' }] },
            { key: 'options', label: 'Seçenekler', type: 'textarea', help: 'Her satıra bir seçenek yaz.', showIf: ['type', 'SELECT'] },
            { key: 'help', label: 'Açıklama (isteğe bağlı)', type: 'text', span: 4 },
            { key: 'required', label: 'Zorunlu', type: 'check', span: 2 },
          ]}
        />
        {e.status !== 'ARCHIVED' && <div><Submit>Formu kaydet</Submit></div>}
      </ActionForm>
    </section>
  )
}
