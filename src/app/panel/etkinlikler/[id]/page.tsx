import type { Metadata } from 'next'
import { updateGeneralAction } from '@/modules/event/actions'
import { DATE_FIELDS } from '@/modules/event/schema'
import { ActionForm, Field, Submit } from '@/ui/form'
import { localInput } from '@/ui/format'
import { loadEvent, type Params } from './data'

export const metadata: Metadata = { title: 'Etkinlik ayarları' }

export default async function General({ params }: Params) {
  const e = await loadEvent((await params).id)
  return (
    <ActionForm action={updateGeneralAction} className="stack wide">
      <input type="hidden" name="eventId" value={e.id} />
      <section className="card stack"><h2>Tanıtım</h2>
        <div className="grid2"><Field name="name" label="Etkinlik adı" defaultValue={e.name} /><Field name="year" label="Yıl" type="number" defaultValue={String(e.year)} /></div>
        <Field name="slug" label="Sayfa adresi" defaultValue={e.slug} readOnly={e.status !== 'DRAFT'} help={e.status === 'DRAFT' ? `/etkinlik/${e.slug} biçiminde görünür.` : 'Yayındaki etkinliğin adresi değişmez.'} />
        <Field name="summary" label="Kısa özet" defaultValue={e.summary} />
        <Field name="description" label="Açıklama" rows={4} defaultValue={e.description} />
        <Field name="rules" label="Kurallar" rows={5} optional defaultValue={e.rules.join('\n')} help="Her satır ayrı bir kural olur." />
        <div className="grid2"><Field name="location" label="Yer" defaultValue={e.location} /><Field name="contactEmail" label="İletişim e-postası" type="email" defaultValue={e.contactEmail} /></div>
        <label className="check"><input type="checkbox" name="listed" value="1" defaultChecked={e.listed} />Sitede listele. Kapalıysa yalnızca bağlantıyı bilen açar.</label>
      </section>
      <section className="card stack"><h2>Tarihler</h2><p className="soft">Türkiye saatiyle. Etkinliğin aşaması bu tarihlere göre kendiliğinden değişir.</p>
        <div className="grid2">{DATE_FIELDS.map(([key, label]) => <Field key={key} name={key} label={label} type="datetime-local" defaultValue={localInput(e[key])} />)}</div>
      </section>
      <section className="card stack"><h2>Kontenjan</h2>
        <div className="grid2"><Field name="programmerQuota" label="Programcı" type="number" min={0} defaultValue={String(e.programmerQuota)} /><Field name="designerQuota" label="Tasarımcı" type="number" min={0} defaultValue={String(e.designerQuota)} /><Field name="correctionLimit" label="Düzeltme hakkı" type="number" min={0} max={5} defaultValue={String(e.correctionLimit)} help="Gönderilen başvuru en fazla kaç kez düzeltmeye açılabilir?" /></div>
      </section>
      <section className="card stack"><h2>Kişisel veriler</h2><p className="soft">Süreler sonuçların açıklanmasıyla başlar. Dolunca veriler kendiliğinden silinir; bölüm, sınıf ve sonuç istatistik için kalır.</p>
        <div className="grid2"><Field name="transcriptKeepMonths" label="Transkriptleri sakla (ay)" type="number" min={1} max={60} defaultValue={String(e.transcriptKeepMonths)} /><Field name="personalKeepMonths" label="Başvuru bilgilerini sakla (ay)" type="number" min={1} max={120} defaultValue={String(e.personalKeepMonths)} help="Ad, numara, telefon, ortalama ve yanıtlar" /></div>
      </section>
      {e.status !== 'ARCHIVED' && <div><Submit>Kaydet</Submit></div>}
    </ActionForm>
  )
}
