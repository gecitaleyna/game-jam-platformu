import type { Metadata } from 'next'
import { updateSelectionSettingsAction } from '@/modules/event/actions'
import { ClassPicker } from '@/ui/class-picker'
import { ActionForm, Field, Submit } from '@/ui/form'
import { ListEditor } from '@/ui/list-editor'
import { loadEvent, type Params } from '../data'

export const metadata: Metadata = { title: 'Aday seçimi ayarları' }

export default async function SelectionSettings({ params }: Params) {
  const e = await loadEvent((await params).id)
  const locked = e.status === 'ARCHIVED' || !!e.selectionPublishedAt
  return (
    <ActionForm action={updateSelectionSettingsAction} className="stack wide">
      <input type="hidden" name="eventId" value={e.id} />
      {e.selectionPublishedAt && e.status !== 'ARCHIVED' && <p className="notice">Sonuçlar açıklandığı için bu ayarlar artık değişmez.</p>}
      <section className="card stack"><h2>Puanlama ölçütleri</h2><p className="soft">Her organizatör ölçütlere 0–10 puan verir. Ağırlıklar yüzdedir ve toplamı 100 olmalıdır.</p>
        <ListEditor
          key={e.criteria.map((c) => c.id).join()} itemLabel="Ölçüt" addLabel="Ölçüt ekle" blank={{ label: '', help: '', weight: 10 }} sumOf={{ key: 'weight', target: 100, label: 'Toplam' }}
          initial={e.criteria.map((c) => ({ id: c.id, label: c.label, help: c.help ?? '', weight: c.weight }))}
          columns={[{ key: 'label', label: 'Ölçüt', type: 'text', span: 4 }, { key: 'weight', label: 'Ağırlık (%)', type: 'number', span: 2 }, { key: 'help', label: 'Puanlayana not (isteğe bağlı)', type: 'text' }]}
        />
      </section>
      <section className="card stack"><h2>Öncelikler</h2>
        <ClassPicker initial={e.priorityClasses} />
        <div className="grid2"><Field name="classBonus" label="Öncelikli sınıfa ek puan" type="number" min={0} max={100} defaultValue={String(e.classBonus)} /><Field name="rejectedBonus" label="Daha önce reddedilene ek puan" type="number" min={0} max={100} defaultValue={String(e.rejectedBonus)} /></div>
      </section>
      <section className="card stack"><h2>Yedekler ve davet</h2>
        <div className="grid2"><Field name="reserveQuota" label="Kategori başına yedek sayısı" type="number" min={0} defaultValue={String(e.reserveQuota)} /><Field name="confirmHours" label="Yanıt süresi (saat)" type="number" min={1} max={720} defaultValue={String(e.confirmHours)} help="Süre dolunca yer boşalır." /></div>
        <label className="check"><input type="checkbox" name="autoInvite" value="1" defaultChecked={e.autoInvite} />Yer boşalınca sıradaki yedeği kendiliğinden davet et</label>
      </section>
      {!locked && <div><Submit>Ayarları kaydet</Submit></div>}
    </ActionForm>
  )
}
