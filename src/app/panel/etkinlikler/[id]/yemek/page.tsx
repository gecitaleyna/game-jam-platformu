import type { Metadata } from 'next'
import { deleteMealAction, saveMealAction } from '@/modules/logistics/actions'
import { getMeals } from '@/modules/logistics/resources'
import { requirePageUser } from '@/server/session'
import { ActionForm, ConfirmButton, Field, Submit } from '@/ui/form'
import { dayTime, decimal, lira, localInput } from '@/ui/format'
import { loadEvent, type Params } from '../data'

export const metadata: Metadata = { title: 'Yemek ve ikram' }

export default async function Meals({ params }: Params) {
  const e = await loadEvent((await params).id)
  const { meals, people } = (await getMeals(await requirePageUser(), e.id))!
  const open = e.status !== 'ARCHIVED'
  const now = new Date()
  const form = (m?: (typeof meals)[number]) => (
    <ActionForm action={saveMealAction}><input type="hidden" name="eventId" value={e.id} /><input type="hidden" name="mealId" value={m?.id ?? ''} />
      <Field name="name" label="Öğün" maxLength={80} defaultValue={m?.name} /><Field name="menu" label="Menü" optional rows={2} maxLength={400} defaultValue={m?.menu} help="Alerjen ve vejetaryen seçeneği de yaz; katılımcılar menüyü görür." />
      <Field name="servesAt" label="Tarih ve saat" type="datetime-local" defaultValue={localInput(m?.servesAt ?? e.campStarts)} /><Field name="location" label="Yer" maxLength={120} defaultValue={m?.location ?? e.location} />
      <div className="grid2"><Field name="servings" label="Kaç kişilik?" type="number" min={1} defaultValue={String(m?.servings ?? (people || ''))} /><Field name="unit" label="Kişi başı tahminî ücret (TL)" optional inputMode="decimal" defaultValue={m && decimal(m.unitKurus / 100)} /></div>
      {m && <Field name="paid" label="Ödenen toplam (TL)" optional inputMode="decimal" help="Yazınca bütçede gerçekleşen gider olur." defaultValue={m.paidKurus === null ? '' : decimal(m.paidKurus / 100)} />}
      <div><Submit className={m ? 'btn sm' : 'btn'}>{m ? 'Kaydet' : 'Öğünü ekle'}</Submit></div>
    </ActionForm>
  )
  return (
    <div className="sidecol">
      <section className="card stack"><h2>Yemek ve ikram planı</h2>
        {!meals.length ? <p className="soft">Henüz öğün yok. Eklediğin öğünler katılımcının programında görünür, tutarlar yalnızca bütçeye yansır.</p> : <p className="soft">Planlanan toplam {lira(meals.reduce((n, m) => n + m.servings * m.unitKurus, 0))}, ödenen {lira(meals.reduce((n, m) => n + (m.paidKurus ?? 0), 0))}. Etkinlikte {people} kişi var.</p>}
        {meals.map((m) => (
          <article className="entry" key={m.id}><div className="row between"><b>{m.name}</b><span className="num">{dayTime(m.servesAt)}</span></div>{m.menu && <p className="body">{m.menu}</p>}
            <span className="soft small">{m.location}. {m.servings} kişilik, kişi başı {lira(m.unitKurus)}{m.paidKurus !== null && `, ödenen ${lira(m.paidKurus)}`}</span>
            <div className="row">{m.servings < people && <span className="tag warn">{people - m.servings} kişi eksik</span>}{m.servesAt < now && m.paidKurus === null && m.unitKurus > 0 && <span className="tag warn">Ödenen tutar girilmedi</span>}</div>
            {open && <details className="act"><summary>Düzenle</summary><div className="stack">{form(m)}<ActionForm action={deleteMealAction}><input type="hidden" name="mealId" value={m.id} /><ConfirmButton className="btn ghost sm" title="Öğünü silelim mi?" text={`${m.name} plandan ve bütçeden kalkar.`} confirm="Öğünü sil">Öğünü sil</ConfirmButton></ActionForm></div></details>}
          </article>
        ))}
      </section>
      {open && <section className="card stack"><h2>Öğün ekle</h2>{form()}</section>}
    </div>
  )
}
