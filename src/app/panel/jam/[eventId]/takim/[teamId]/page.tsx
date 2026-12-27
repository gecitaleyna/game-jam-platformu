import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { Suspense } from 'react'
import { z } from 'zod'
import { addDevlogAction, addTaskAction, askSupportAction, removeDevlogAction, updateTeamAction } from '@/modules/jam/actions'
import { CATEGORY_SHORT } from '@/modules/jam/schema'
import { getWorkspace } from '@/modules/jam/workspace'
import { getTeamResources } from '@/modules/logistics/resources'
import { AppError } from '@/server/errors'
import { ActionForm, ConfirmButton, Field, Submit } from '@/ui/form'
import { dayTime } from '@/ui/format'
import { ImageUpload } from '@/ui/jam/image-upload'
import { RepoCard } from '@/ui/jam/repo-card'
import { SupportCard } from '@/ui/jam/support-card'
import { TaskBoard } from '@/ui/jam/task-board'
import { TeamFlower, TeamMark } from '@/ui/jam/team-flower'
import { loadCamp } from '../../../../egitim/[eventId]/data'

export const metadata: Metadata = { title: 'Çalışma alanı' }

export default async function Workspace({ params }: { params: Promise<{ eventId: string; teamId: string }> }) {
  const { eventId, teamId } = await params
  const { user, event } = await loadCamp(eventId)
  if (!z.uuid().safeParse(teamId).success) notFound()
  const w = await getWorkspace(user, teamId).catch((e) => { if (e instanceof AppError) notFound(); throw e })
  const place = await getTeamResources(teamId)
  if (w.team.eventId !== event.id) notFound()
  const { team, canEdit } = w
  const members = w.members.map((m) => m.user)
  const colorTypes = new Set(w.inputs?.types.filter((t) => t.kind === 'COLOR').map((t) => t.id))
  const colors = w.inputs?.entries.filter((e) => colorTypes.has(e.typeId)).map((e) => e.value) ?? []
  const done = w.tasks.filter((t) => t.status === 'DONE').length
  return (
    <>
      <section className="card teamhead">{team.logoId ? <TeamMark team={team} size={132} /> : <TeamFlower number={team.number} colors={colors} size={132} />}
        <div className="stack tight"><h2>{team.name}</h2>{team.profile ? <p className="body">{team.profile}</p> : canEdit && <p className="soft">Aşağıdan takımınıza bir ad ve kısa bir tanıtım ekleyin.</p>}
          <p className="soft">{members.map((m) => m.name).join(', ')}</p></div>
      </section>
      {!w.writable && <p className="notice">Jam bitti. Çalışma alanını görebilirsiniz ama değiştiremezsiniz.</p>}
      {w.writable && !canEdit && <p className="notice">Bu alanı izliyorsun. Değişiklikleri yalnızca takım üyeleri yapabilir.</p>}

      <section className="card stack"><div className="row between"><h2>Görevler</h2>{w.tasks.length > 0 && <span className="soft num">{done} / {w.tasks.length} bitti</span>}</div>
        {canEdit && <ActionForm action={addTaskAction}><input type="hidden" name="teamId" value={team.id} /><div className="taskadd"><Field name="title" label="Yeni görev" maxLength={160} autoComplete="off" /><Field name="assigneeId" label="Sorumlu" optional emptyLabel="Kimse almadı" options={members.map((m) => ({ value: m.id, label: m.name }))} /><Submit>Ekle</Submit></div></ActionForm>}
        <TaskBoard editable={canEdit} members={members} tasks={w.tasks.map(({ id, title, status, assigneeId }) => ({ id, title, status, assigneeId }))} />
      </section>

      <div className="sidecol">
        <div className="stack wide">
          <section className="card stack"><h2>Devlog</h2>
            {canEdit && <details><summary>Yeni kayıt yaz</summary><ActionForm action={addDevlogAction}><input type="hidden" name="teamId" value={team.id} /><Field name="title" label="Başlık" maxLength={120} /><Field name="body" label="Neler yaptınız?" rows={5} maxLength={5000} /><div><Submit>Kaydı ekle</Submit></div></ActionForm></details>}
            {!w.devlogs.length && <p className="soft">Henüz kayıt yok.</p>}
            {w.devlogs.map((d) => (
              <article className="thread" key={d.id}><h3>{d.title}</h3><span className="soft small">{d.author.name}, {dayTime(d.createdAt)}</span><p className="body">{d.body}</p>
                {d.imageId && <img className="shot" src={`/api/takim-gorseli/${d.imageId}`} alt={`${d.title} görseli`} loading="lazy" />}
                {canEdit && d.authorId === user.id && <div className="row"><ImageUpload target="devlog" id={d.id} label={d.imageId ? 'Görseli değiştir' : 'Görsel ekle'} /><ActionForm action={removeDevlogAction}><input type="hidden" name="devlogId" value={d.id} /><ConfirmButton className="btn ghost sm" title="Kaydı silelim mi?" text={`“${d.title}” kaydı silinir, geri alınamaz.`} confirm="Sil">Sil</ConfirmButton></ActionForm></div>}
              </article>
            ))}
          </section>
          <section className="card stack"><h2>Destek talepleri</h2>
            {canEdit && <details><summary>Eğitmenlerden yardım iste</summary><ActionForm action={askSupportAction}><input type="hidden" name="teamId" value={team.id} /><Field name="title" label="Konu" maxLength={120} /><Field name="body" label="Neye takıldınız?" rows={4} maxLength={2000} /><div><Submit>Talebi gönder</Submit></div></ActionForm></details>}
            {!w.supports.length && <p className="soft">Henüz talep yok.</p>}
            {w.supports.map((r) => <SupportCard key={r.id} r={r} staff={w.as !== 'member'} editable={event.status !== 'ARCHIVED'} />)}
          </section>
        </div>
        <div className="stack wide">
          <section className="card stack"><h2>Üyeler</h2>
            {w.members.map((m) => {
              const own = w.inputs?.entries.filter((e) => e.userId === m.userId) ?? []
              const of = (kind: string) => own.filter((e) => w.inputs!.types.find((t) => t.id === e.typeId)?.kind === kind)
              return (
                <div key={m.userId} className="stack tight"><div className="row between"><b>{m.user.name}</b><span className="soft small">{CATEGORY_SHORT[m.category]}</span></div>
                  {own.length > 0 && <div className="row">{of('COLOR').map((e) => <i key={e.slot} className="dot" title={e.value} style={{ background: e.value }} />)}{of('WORD').map((e) => <span key={e.slot} className="tag">{e.value}</span>)}</div>}
                  {of('SENTENCE').map((e) => <p key={e.slot} className="soft">“{e.value}”</p>)}
                </div>
              )
            })}
            {w.inputs && <p className="soft small">Kavram, renk ve cümleleri yalnızca siz ve organizatör görür.</p>}
          </section>
          {(place.workspace || place.equipment.length > 0) && <section className="card stack"><h2>Yeriniz ve ekipman</h2>{place.workspace && <p><b>{place.workspace.name}</b>{place.workspace.note && <><br /><span className="soft">{place.workspace.note}</span></>}</p>}{place.equipment.length > 0 && <ul className="list">{place.equipment.map((q) => <li key={q.id}>{q.quantity} {q.name}{q.shared && ' (alanda ortak)'}{q.detail && <span className="soft">, {q.detail}</span>}</li>)}</ul>}</section>}
          <section className="card stack"><h2>GitHub deposu</h2>{team.repoUrl ? <Suspense fallback={<p className="soft">Son commit’ler yükleniyor…</p>}><RepoCard url={team.repoUrl} /></Suspense> : <p className="soft">Henüz depo bağlanmadı.</p>}</section>
          {canEdit && <section className="card stack"><h2>Takım bilgileri</h2>
            <ActionForm action={updateTeamAction}><input type="hidden" name="teamId" value={team.id} /><Field name="name" label="Takım adı" maxLength={60} defaultValue={team.name} /><Field name="profile" label="Kısa tanıtım" optional rows={3} maxLength={1000} defaultValue={team.profile} /><Field name="repoUrl" label="GitHub deposu" optional type="url" placeholder="https://github.com/hesap/depo" defaultValue={team.repoUrl ?? ''} /><div><Submit>Bilgileri kaydet</Submit></div></ActionForm>
            <ImageUpload target="logo" id={team.id} label={team.logoId ? 'Logoyu değiştir' : 'Logo yükle'} /><p className="soft small">Logo yüklenmezse takımın çiçeği görünür.</p>
          </section>}
        </div>
      </div>
    </>
  )
}
