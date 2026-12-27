import Link from 'next/link'
import type { ReactNode } from 'react'
import { setStatusAction } from '@/modules/event/actions'
import { phaseLabel } from '@/modules/event/service'
import { ActionForm, ConfirmButton } from '@/ui/form'
import { GroupTabs } from '@/ui/group-tabs'
import { loadEvent, type Params } from './data'

const Status = ({ id, to, children }: { id: string; to: string; children: ReactNode }) => (
  <ActionForm action={setStatusAction}><input type="hidden" name="eventId" value={id} /><input type="hidden" name="status" value={to} />{children}</ActionForm>
)

export default async function EventLayout({ children, params }: Params & { children: ReactNode }) {
  const e = await loadEvent((await params).id)
  const base = `/panel/etkinlikler/${e.id}`
  return (
    <>
      <div className="stack tight">
        <Link href="/panel/etkinlikler">Etkinliklere dön</Link>
        <div className="row between">
          <div className="row"><h1>{e.name}</h1><span className={`tag ${e.status === 'PUBLISHED' ? 'ok' : 'warn'}`}>{e.status === 'DRAFT' ? 'Taslak' : e.status === 'ARCHIVED' ? 'Arşiv' : phaseLabel(e)}</span></div>
          <div className="row">
            <Link className="btn ghost sm" href={`/onizleme/${e.id}`}>Ön izle</Link>
            {e.status === 'DRAFT' && <Status id={e.id} to="PUBLISHED"><ConfirmButton className="btn sm" title="Etkinliği yayınlayalım mı?" text={`${e.listed ? 'Etkinlik sitede görünür' : 'Etkinlik yalnızca bağlantıyla açılır'} ve tarihi gelince başvuru alır.`} confirm="Yayınla">Yayınla</ConfirmButton></Status>}
            {e.status === 'PUBLISHED' && e.resultsAt < new Date() && <Status id={e.id} to="ARCHIVED"><ConfirmButton className="btn leaf sm" title="Etkinliği arşivleyelim mi?" text="Sayfası kendi temasıyla kalır ama ayarları bir daha değiştirilemez." confirm="Arşivle">Arşivle</ConfirmButton></Status>}
          </div>
        </div>
      </div>
      {e.status === 'ARCHIVED' && <p className="notice">Bu etkinlik arşivde. Ayarları görebilirsin ama değiştiremezsin; yeni bir etkinliğe kopyalayabilirsin.</p>}
      <GroupTabs label="Etkinlik ayarları" groups={([
        ['Etkinlik', [['', 'Genel'], ['/gorunum', 'Görünüm'], ['/sorular', 'Sorular'], ['/ekip', 'Ekip']]],
        ['Başvuru', [['/form', 'Başvuru formu'], ['/secim', 'Aday seçimi']]],
        ['Kamp', [['/devam', 'Devam koşulu'], ['/girdiler', 'Yaratıcı girdiler']]],
        ['Jam', [['/takimlar', 'Takımlar'], ['/jam', 'Tema ve süre'], ['/oyunlar', 'Oyunlar']]],
        ['Sonuç', [['/juri', 'Jüri'], ['/sonuclar', 'Sonuçlar'], ['/belgeler', 'Belgeler']]],
        ['Kaynaklar', [['/butce', 'Bütçe'], ['/sponsorlar', 'Sponsorlar'], ['/alanlar', 'Alan ve ekipman'], ['/yemek', 'Yemek'], ['/gorevler', 'Görevler']]],
        ['İletişim', [['/duyurular', 'Duyurular'], ['/epostalar', 'E-posta metinleri'], ['/paylasimlar', 'Paylaşımlar']]],
      ] satisfies [string, [string, string][]][]).map(([label, items]) => ({ label, items: items.map(([p, name]) => ({ href: base + p, label: name })) }))} />
      {children}
    </>
  )
}
