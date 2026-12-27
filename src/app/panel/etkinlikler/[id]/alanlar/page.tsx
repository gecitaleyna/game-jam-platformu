import type { Metadata } from 'next'
import { allocateAction, placeTeamAction, returnAction, saveEquipmentAction, saveWorkspacesAction } from '@/modules/logistics/actions'
import { getResources } from '@/modules/logistics/resources'
import { requirePageUser } from '@/server/session'
import { ActionForm, Field, Submit } from '@/ui/form'
import { dayTime } from '@/ui/format'
import { ListEditor } from '@/ui/list-editor'
import { loadEvent, type Params } from '../data'

export const metadata: Metadata = { title: 'Alan ve ekipman' }

export default async function Resources({ params }: Params) {
  const e = await loadEvent((await params).id)
  const { teams, workspaces, equipment } = (await getResources(await requirePageUser(), e.id))!
  const open = e.status !== 'ARCHIVED'
  const out = equipment.flatMap((x) => x.allocations.map((a) => ({ ...a, name: x.name })))
  const targets = [...teams.map((t) => ({ value: `takim:${t.id}`, label: t.name, group: 'Takımlar' })), ...workspaces.map((w) => ({ value: `alan:${w.id}`, label: w.name, group: 'Alanlar' }))]
  const free = equipment.filter((x) => x.free > 0)
  return (
    <>
      <div className="sidecol">
        <section className="card stack"><h2>Çalışma alanları</h2>
          {!workspaces.length && <p className="soft">Takımları yerleştirmek için önce bir alan ekle.</p>}
          {workspaces.map((w) => (
            <article className="entry" key={w.id}><div className="row between"><b>{w.name}</b><span className="num">{w.capacity} kişilik yerin {w.seated} tanesi dolu</span></div>
              <div className="meter" role="img" aria-label={`${w.capacity} yerden ${w.seated} dolu`}><i style={{ width: `${(w.seated / w.capacity) * 100}%` }} /></div>
              <span className="soft small">{w.teams.map((t) => t.team.name).join(', ') || 'Takım yok'}{w.note && `. ${w.note}`}</span></article>
          ))}
          {open && workspaces.length > 0 && teams.length > 0 && <><h3>Takımları yerleştir</h3>
            {teams.map((t) => <ActionForm key={t.id} action={placeTeamAction}><input type="hidden" name="eventId" value={e.id} /><input type="hidden" name="teamId" value={t.id} /><div className="placerow"><Field name="workspaceId" label={`${t.name} (${t._count.members} kişi)`} emptyLabel="Yerleştirilmedi" optional={false} options={workspaces.map((w) => ({ value: w.id, label: w.name }))} defaultValue={t.workspace?.workspaceId} /><Submit className="btn ghost sm">Kaydet</Submit></div></ActionForm>)}</>}
          {open && !teams.length && workspaces.length > 0 && <p className="soft">Takımlar kurulunca buradan yerleştirirsin.</p>}
        </section>
        {open && <section className="card stack"><h2>Alanları düzenle</h2><ActionForm action={saveWorkspacesAction}><input type="hidden" name="eventId" value={e.id} />
          <ListEditor key={workspaces.map((w) => w.id + w.name + w.capacity + w.note).join()} itemLabel="Alan" addLabel="Alan ekle" blank={{ name: '', capacity: '', note: '' }} initial={workspaces.map(({ id, name, capacity, note }) => ({ id, name, capacity, note }))} columns={[{ key: 'name', label: 'Ad', type: 'text', span: 4 }, { key: 'capacity', label: 'Kişi', type: 'number', span: 2 }, { key: 'note', label: 'Not (priz, projeksiyon…)', type: 'text' }]} />
          <div><Submit className="btn ghost">Alanları kaydet</Submit></div></ActionForm></section>}
      </div>
      <div className="sidecol">
        <section className="card stack"><h2>Ekipman</h2>
          {!equipment.length ? <p className="soft">Bilgisayar, tablet ya da kablo gibi ekipmanı ekle; kime verildiğini burada izle.</p> : <div className="scroll"><table><thead><tr><th>Ekipman</th><th>Toplam</th><th>Verilen</th><th>Elde</th></tr></thead><tbody>
            {equipment.map((x) => <tr key={x.id}><td><b>{x.name}</b>{x.detail && <><br /><span className="soft small">{x.detail}</span></>}</td><td className="num">{x.quantity}</td><td className="num">{x.quantity - x.free}</td><td className="num"><span className={`tag ${x.free ? '' : 'warn'}`}>{x.free}</span></td></tr>)}
          </tbody></table></div>}
          {open && free.length > 0 && targets.length > 0 && <><h3>Ekipman ver</h3><ActionForm action={allocateAction}><div className="grid2"><Field name="equipmentId" label="Ekipman" options={free.map((x) => ({ value: x.id, label: `${x.name} (elde ${x.free})` }))} /><Field name="target" label="Takım ya da alan" options={targets} /></div><Field name="quantity" label="Adet" type="number" min={1} defaultValue="1" /><div><Submit>Ver</Submit></div></ActionForm></>}
          {out.some((a) => !a.returnedAt) && <><h3>Dışarıdakiler</h3>{out.filter((a) => !a.returnedAt).map((a) => <div className="row between" key={a.id}><span><b>{a.quantity} {a.name}</b><br /><span className="soft small">{a.team?.name ?? a.workspace?.name}, {dayTime(a.givenAt)}</span></span>{open && <ActionForm action={returnAction}><input type="hidden" name="allocationId" value={a.id} /><Submit className="btn ghost sm" aria-label={`${a.quantity} ${a.name}, ${a.team?.name ?? a.workspace?.name}: geri alındı`}>Geri alındı</Submit></ActionForm>}</div>)}</>}
          {out.some((a) => a.returnedAt) && <details><summary>Geri alınanlar</summary><div className="stack tight">{out.filter((a) => a.returnedAt).map((a) => <span className="small" key={a.id}>{a.quantity} {a.name}, {a.team?.name ?? a.workspace?.name}. {dayTime(a.givenAt)} verildi, {dayTime(a.returnedAt!)} alındı.</span>)}</div></details>}
        </section>
        {open && <section className="card stack"><h2>Envanteri düzenle</h2><ActionForm action={saveEquipmentAction}><input type="hidden" name="eventId" value={e.id} />
          <ListEditor key={equipment.map((x) => x.id + x.name + x.quantity + x.detail).join()} itemLabel="Ekipman" addLabel="Ekipman ekle" blank={{ name: '', quantity: '1', detail: '' }} initial={equipment.map(({ id, name, quantity, detail }) => ({ id, name, quantity, detail }))} columns={[{ key: 'name', label: 'Ad', type: 'text', span: 4 }, { key: 'quantity', label: 'Adet', type: 'number', span: 2 }, { key: 'detail', label: 'Özellik ya da not', type: 'text' }]} />
          <div><Submit className="btn ghost">Envanteri kaydet</Submit></div></ActionForm></section>}
      </div>
    </>
  )
}
