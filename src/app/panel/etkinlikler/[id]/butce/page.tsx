import type { Metadata } from 'next'
import Link from 'next/link'
import { deleteEntryAction, saveCategoriesAction, saveEntryAction } from '@/modules/finance/actions'
import { getBudget, type Budget } from '@/modules/finance/budget'
import { BUDGET_LABEL } from '@/modules/finance/schema'
import { requirePageUser } from '@/server/session'
import { ActionForm, ConfirmButton, Field, Submit } from '@/ui/form'
import { dayYear, decimal, lira, localInput } from '@/ui/format'
import { ListEditor } from '@/ui/list-editor'
import { loadEvent, type Params } from '../data'

export const metadata: Metadata = { title: 'Bütçe' }

const day = (d: Date) => localInput(d).slice(0, 10)

export default async function BudgetPage({ params }: Params) {
  const e = await loadEvent((await params).id)
  const b = (await getBudget(await requirePageUser(), e.id))!
  const open = e.status !== 'ARCHIVED'
  const options = b.categories.map((c) => ({ value: c.id, label: c.name, group: BUDGET_LABEL[c.kind] }))
  const source: Record<string, string> = { sponsorlar: `/panel/etkinlikler/${e.id}/sponsorlar`, hakedis: `/panel/egitim/${e.id}/hakedis`, yemek: `/panel/etkinlikler/${e.id}/yemek` }
  const entryForm = (x?: Budget['entries'][number]) => (
    <ActionForm action={saveEntryAction}><input type="hidden" name="eventId" value={e.id} /><input type="hidden" name="entryId" value={x?.id ?? ''} />
      <Field name="categoryId" label="Kategori" options={options} defaultValue={x?.categoryId} /><Field name="description" label="Açıklama" maxLength={200} defaultValue={x?.description} />
      <div className="grid2"><Field name="amount" label="Tutar (TL)" inputMode="decimal" defaultValue={x && decimal(x.amountKurus / 100)} /><Field name="date" label="Tarih" type="date" defaultValue={day(x?.occurredAt ?? new Date())} /></div>
      <div><Submit className={x ? 'btn sm' : 'btn'}>{x ? 'Düzelt' : 'Kaydı ekle'}</Submit></div>
    </ActionForm>
  )
  return (
    <>
      <section className="card stack">
        <div className="row between"><h2>Maliyet raporu</h2><div className="row"><a className="btn ghost sm" href={`/api/butce/${e.id}`}>Excel için CSV</a><a className="btn ghost sm" href={`/api/butce/${e.id}?bicim=pdf`}>PDF rapor</a></div></div>
        <dl className="facts big"><div><dt>Gerçekleşen gelir</dt><dd className="num">{lira(b.income.actual)}</dd></div><div><dt>Gerçekleşen gider</dt><dd className="num">{lira(b.expense.actual)}</dd></div><div><dt>{b.net.actual < 0 ? 'Açık' : 'Kalan'}</dt><dd className="num">{lira(Math.abs(b.net.actual))}</dd></div><div><dt>Katılımcı başına gider</dt><dd className="num">{b.perPerson === null ? 'Katılımcı yok' : lira(b.perPerson)}</dd></div></dl>
        {b.net.planned < 0 && <p className="notice warn">Planda {lira(-b.net.planned)} açık var. Gelir ekle ya da gideri azalt.</p>}
        {b.missingRates > 0 && <p className="notice warn">{b.missingRates} eğitim görevinin ücreti girilmemiş. <Link href={source.hakedis!}>Ücretleri tamamla</Link></p>}
        {(['INCOME', 'EXPENSE'] as const).map((kind) => {
          const total = kind === 'INCOME' ? b.income : b.expense
          return (
            <div className="scroll" key={kind}><table className="money"><caption>{kind === 'INCOME' ? 'Gelirler' : 'Giderler'}</caption><thead><tr><th>Kategori</th><th>Planlanan</th><th>Gerçekleşen</th></tr></thead>
              <tbody>{b.lines.filter((l) => l.kind === kind).map((l) => <tr key={l.id ?? l.name}><td>{l.auto ? <Link href={source[l.auto]!}>{l.name}</Link> : l.name}{kind === 'EXPENSE' && l.planned > 0 && l.actual > l.planned && <> <span className="tag bad">{lira(l.actual - l.planned)} aşıldı</span></>}</td><td className="num">{lira(l.planned)}</td><td className="num">{lira(l.actual)}</td></tr>)}</tbody>
              <tfoot><tr><th>Toplam</th><td className="num">{lira(total.planned)}</td><td className="num">{lira(total.actual)}</td></tr></tfoot></table></div>
          )
        })}
        <p className="soft small">Bağlantılı satırlar kendi sayfalarından hesaplanır, buraya ayrıca yazma.{b.unpaid > 0 && ` Onaylanan eğitmen ücretlerinin ${lira(b.unpaid)} tutarı henüz ödenmedi.`}{b.inKind > 0 && ` Ayni desteklerin tahminî değeri ${lira(b.inKind)}; gelire katılmaz.`}</p>
      </section>
      <div className="sidecol">
        <section className="card stack"><h2>Gelir ve gider kayıtları</h2>
          {!b.entries.length && <p className="soft">Henüz kayıt yok.</p>}
          {b.entries.map((x) => (
            <article className="entry" key={x.id}>
              <div className="row between"><b>{x.description}</b><b className="num">{x.category.kind === 'INCOME' ? '+' : '−'}{lira(x.amountKurus)}</b></div>
              <span className="soft small">{x.category.name}, {dayYear(x.occurredAt)}. Kaydeden: {x.createdBy.name}</span>
              {open && <details className="act"><summary>Düzelt ya da sil</summary><div className="stack">{entryForm(x)}<ActionForm action={deleteEntryAction}><input type="hidden" name="entryId" value={x.id} /><ConfirmButton className="btn ghost sm" title="Kaydı silelim mi?" text={`${x.description}, ${lira(x.amountKurus)}. Silme işlemi denetim kaydında kalır.`} confirm="Kaydı sil">Kaydı sil</ConfirmButton></ActionForm></div></details>}
            </article>
          ))}
        </section>
        {open && <div className="stack wide">
          <section className="card stack"><h2>Kayıt ekle</h2>{options.length ? entryForm() : <p className="soft">Önce aşağıdan bir kategori ekle.</p>}</section>
          <section className="card stack"><h2>Kategoriler ve plan</h2>
            <ActionForm action={saveCategoriesAction}><input type="hidden" name="eventId" value={e.id} />
              <ListEditor key={b.categories.map((c) => c.id + c.name + c.plannedKurus + c.kind).join()} itemLabel="Kategori" addLabel="Kategori ekle" blank={{ kind: 'EXPENSE', name: '', planned: '' }} initial={b.categories.map(({ id, kind, name, plannedKurus }) => ({ id, kind, name, planned: decimal(plannedKurus / 100) }))}
                columns={[{ key: 'name', label: 'Ad', type: 'text' }, { key: 'kind', label: 'Tür', type: 'select', span: 3, options: [{ value: 'EXPENSE', label: 'Gider' }, { value: 'INCOME', label: 'Gelir' }] }, { key: 'planned', label: 'Plan (TL)', type: 'text', span: 3 }]} />
              <div><Submit className="btn ghost">Planı kaydet</Submit></div></ActionForm>
          </section>
        </div>}
      </div>
    </>
  )
}
