import type { Metadata } from 'next'
import { addSupportAction, deleteSponsorAction, deleteSupportAction, receiveSupportAction, saveSponsorAction, saveTiersAction } from '@/modules/finance/actions'
import { SUPPORT_LABEL } from '@/modules/finance/schema'
import { getSponsorBoard } from '@/modules/finance/sponsors'
import { requirePageUser } from '@/server/session'
import { ActionForm, Check, ConfirmButton, Field, Submit } from '@/ui/form'
import { dayYear, lira } from '@/ui/format'
import { ImageUpload } from '@/ui/jam/image-upload'
import { ListEditor } from '@/ui/list-editor'
import { loadEvent, type Params } from '../data'

export const metadata: Metadata = { title: 'Sponsorlar' }

export default async function Sponsors({ params }: Params) {
  const e = await loadEvent((await params).id)
  const tiers = (await getSponsorBoard(await requirePageUser(), e.id))!
  const open = e.status !== 'ARCHIVED'
  const options = tiers.map((t) => ({ value: t.id, label: t.name }))
  const form = (s?: (typeof tiers)[number]['sponsors'][number]) => (
    <ActionForm action={saveSponsorAction}><input type="hidden" name="eventId" value={e.id} /><input type="hidden" name="sponsorId" value={s?.id ?? ''} />
      <div className="grid2"><Field name="name" label="Sponsorun adı" maxLength={80} defaultValue={s?.name} /><Field name="tierId" label="Kategori" options={options} defaultValue={s?.tierId} /></div>
      <Field name="url" label="Web adresi" optional type="url" placeholder="https://" defaultValue={s?.url ?? ''} />
      <Check name="visible" label="Etkinlik sayfasında göster" defaultChecked={s?.visible ?? true} /><div><Submit className={s ? 'btn sm' : 'btn'}>{s ? 'Kaydet' : 'Sponsoru ekle'}</Submit></div>
    </ActionForm>
  )
  return (
    <div className="sidecol">
      <div className="stack wide">
        {tiers.every((t) => !t.sponsors.length) && <div className="card empty"><h2>Henüz sponsor yok</h2><p className="soft">Eklediğin sponsorlar, logolarıyla birlikte etkinlik sayfasında görünür.</p></div>}
        {tiers.filter((t) => t.sponsors.length).map((t) => (
          <section className="card stack" key={t.id}><h2>{t.name}</h2>
            {t.sponsors.map((s) => (
              <article className="stack sponsoredit" key={s.id}>
                <div className="row"><span className="sponsor sm">{s.logoId ? <img src={`/api/gorsel/${s.logoId}`} alt="" /> : <b>{s.name[0]}</b>}</span><div><h3>{s.name}</h3>{s.url && <a className="small" href={s.url} target="_blank" rel="noreferrer noopener">{new URL(s.url).hostname}</a>}</div>{!s.visible && <span className="tag warn">Sayfada gizli</span>}</div>
                {s.supports.map((x) => (
                  <div className="row between support" key={x.id}>
                    <div><b className="num">{x.amountKurus === null ? 'Değeri belirtilmedi' : lira(x.amountKurus)}</b> <span className="soft small">{SUPPORT_LABEL[x.kind]}</span><br />{x.description}</div>
                    <div className="row"><span className={`tag ${x.receivedAt ? 'ok' : ''}`}>{x.receivedAt ? `Alındı, ${dayYear(x.receivedAt)}` : 'Söz verildi'}</span>
                      {open && <ActionForm action={receiveSupportAction}><input type="hidden" name="supportId" value={x.id} /><input type="hidden" name="on" value={x.receivedAt ? '0' : '1'} /><Submit className={`btn sm ${x.receivedAt ? 'ghost' : 'leaf'}`}>{x.receivedAt ? 'Teslimi geri al' : 'Teslim alındı'}</Submit></ActionForm>}
                      {open && !x.receivedAt && <ActionForm action={deleteSupportAction}><input type="hidden" name="supportId" value={x.id} /><ConfirmButton className="btn ghost sm" title="Desteği silelim mi?" text={`${x.description} kaydı silinir.`} confirm="Sil">Sil</ConfirmButton></ActionForm>}</div>
                  </div>
                ))}
                {open && <>
                  <details className="act"><summary>Destek ekle</summary><ActionForm action={addSupportAction}><input type="hidden" name="sponsorId" value={s.id} />
                    <div className="grid2"><Field name="kind" label="Tür" options={[{ value: 'CASH', label: 'Nakdî (para)' }, { value: 'IN_KIND', label: 'Ayni (ürün ya da hizmet)' }]} /><Field name="amount" label="Tutar ya da tahminî değer (TL)" inputMode="decimal" help="Ayni destekte boş bırakabilirsin." /></div>
                    <Field name="description" label="Açıklama" maxLength={200} /><Check name="received" label="Teslim alındı" defaultChecked={false} /><div><Submit className="btn sm">Ekle</Submit></div></ActionForm></details>
                  <details className="act"><summary>Bilgileri ve logoyu düzenle</summary><div className="stack">{form(s)}<ImageUpload target="sponsor" id={s.id} label={s.logoId ? 'Logoyu değiştir' : 'Logo yükle'} />
                    {!s.supports.some((x) => x.receivedAt) && <ActionForm action={deleteSponsorAction}><input type="hidden" name="sponsorId" value={s.id} /><ConfirmButton className="btn ghost sm" title={`${s.name} silinsin mi?`} text="Sponsor ve söz verdiği destekler silinir." confirm="Sponsoru sil">Sponsoru sil</ConfirmButton></ActionForm>}</div></details>
                </>}
              </article>
            ))}
          </section>
        ))}
      </div>
      {open && <div className="stack wide">
        <section className="card stack"><h2>Sponsor ekle</h2>{options.length ? form() : <p className="soft">Önce bir kategori ekle.</p>}</section>
        <section className="card stack"><h2>Kategoriler</h2><p className="soft small">Üstteki kategori sayfada önce ve daha büyük görünür.</p>
          <ActionForm action={saveTiersAction}><input type="hidden" name="eventId" value={e.id} /><ListEditor key={tiers.map((t) => t.id + t.name).join()} itemLabel="Kategori" addLabel="Kategori ekle" blank={{ name: '' }} initial={tiers.map(({ id, name }) => ({ id, name }))} columns={[{ key: 'name', label: 'Ad', type: 'text' }]} /><div><Submit className="btn ghost">Kategorileri kaydet</Submit></div></ActionForm>
        </section>
      </div>}
    </div>
  )
}
