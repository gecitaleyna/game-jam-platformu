import type { Metadata } from 'next'
import { deleteTaskAction, saveTaskAction, taskStatusAction } from '@/modules/logistics/actions'
import { EVENT_TASK_LABEL } from '@/modules/logistics/schema'
import { getTasks } from '@/modules/logistics/tasks'
import { requirePageUser } from '@/server/session'
import { ActionForm, ConfirmButton, Field, Submit } from '@/ui/form'
import { dayTime, localInput } from '@/ui/format'
import { loadEvent, type Params } from '../data'

export const metadata: Metadata = { title: 'Görevler' }

const COLUMNS = ['TODO', 'DOING', 'DONE'] as const

export default async function Tasks({ params }: Params) {
  const e = await loadEvent((await params).id)
  const { tasks, people } = (await getTasks(await requirePageUser(), e.id))!
  const open = e.status !== 'ARCHIVED'
  const now = new Date()
  const form = (t?: (typeof tasks)[number]) => (
    <ActionForm action={saveTaskAction}><input type="hidden" name="eventId" value={e.id} /><input type="hidden" name="taskId" value={t?.id ?? ''} />
      <Field name="title" label="Görev" maxLength={120} defaultValue={t?.title} /><Field name="detail" label="Ayrıntı" optional rows={3} maxLength={1000} defaultValue={t?.detail} />
      <Field name="assigneeId" label="Sorumlu" optional emptyLabel="Henüz kimse" options={people.map((p) => ({ value: p.id, label: p.name }))} defaultValue={t?.assigneeId ?? ''} /><Field name="dueAt" label="Son tarih" optional type="datetime-local" defaultValue={t?.dueAt ? localInput(t.dueAt) : ''} />
      <div><Submit className={t ? 'btn sm' : 'btn'}>{t ? 'Kaydet' : 'Görevi ekle'}</Submit></div>
    </ActionForm>
  )
  const Move = ({ id, to, children, className }: { id: string; to: string; children: string; className: string }) => <ActionForm action={taskStatusAction}><input type="hidden" name="taskId" value={id} /><input type="hidden" name="status" value={to} /><Submit className={className}>{children}</Submit></ActionForm>
  return (
    <>
      <div className="board">
        {COLUMNS.map((status, i) => {
          const list = tasks.filter((t) => t.status === status)
          return (
            <section key={status} aria-label={EVENT_TASK_LABEL[status]}><header className="row between"><h2 style={{ fontSize: 18 }}>{EVENT_TASK_LABEL[status]}</h2><span className="soft num">{list.length}</span></header>
              {list.map((t) => (
                <article key={t.id} className={status === 'DONE' ? 'done' : ''}><p>{t.title}</p>{t.detail && <span className="small body">{t.detail}</span>}
                  <span className="soft small">{t.assignee?.name ?? 'Sorumlu yok'}</span>
                  {t.dueAt && <span className={status !== 'DONE' && t.dueAt < now ? 'tag bad' : 'small'}>{status !== 'DONE' && t.dueAt < now ? 'Gecikti: ' : 'Son: '}{dayTime(t.dueAt)}</span>}
                  {open && <><div className="row">{i > 0 && <Move id={t.id} to={COLUMNS[i - 1]!} className="btn ghost sm">Geri al</Move>}{i < 2 && <Move id={t.id} to={COLUMNS[i + 1]!} className="btn leaf sm">{i ? 'Bitir' : 'Başla'}</Move>}</div>
                    <details className="act"><summary>Düzenle</summary><div className="stack">{form(t)}<ActionForm action={deleteTaskAction}><input type="hidden" name="taskId" value={t.id} /><ConfirmButton className="btn ghost sm" title="Görevi silelim mi?" text={t.title} confirm="Görevi sil">Görevi sil</ConfirmButton></ActionForm></div></details></>}
                </article>
              ))}
              {!list.length && <p className="soft small">Burada görev yok.</p>}
            </section>
          )
        })}
      </div>
      {open && <section className="card stack" style={{ width: '100%', maxWidth: 640, justifySelf: 'start' }}><h2>Görev ekle</h2>{form()}<p className="soft small">Sorumlu olarak yalnızca bu etkinliğin organizatörleri seçilebilir; seçtiğin kişiye bildirim gider.</p></section>}
    </>
  )
}
