'use client'

import { startTransition, useOptimistic, useState } from 'react'
import { removeTaskAction, updateTaskAction } from '@/modules/jam/actions'

type Status = 'TODO' | 'DOING' | 'DONE'
export type Task = { id: string; title: string; status: Status; assigneeId: string | null }
const COLUMNS: [Status, string][] = [['TODO', 'Yapılacak'], ['DOING', 'Yapılıyor'], ['DONE', 'Bitti']]

export function TaskBoard({ tasks, members, editable }: { tasks: Task[]; members: { id: string; name: string }[]; editable: boolean }) {
  const [error, setError] = useState('')
  const [shown, change] = useOptimistic(tasks, (all, next: { id: string } & Partial<Task> & { gone?: boolean }) => all.flatMap((t) => (t.id !== next.id ? [t] : next.gone ? [] : [{ ...t, ...next }])))

  const send = (task: Task, next: Partial<Task>) =>
    startTransition(async () => {
      change({ id: task.id, ...next })
      const form = new FormData()
      form.set('taskId', task.id)
      form.set('status', next.status ?? task.status)
      form.set('assigneeId', (next.assigneeId === undefined ? task.assigneeId : next.assigneeId) ?? '')
      const result = await updateTaskAction({}, form)
      setError(result.ok ? '' : (result.message ?? 'Görev değiştirilemedi.'))
    })
  const remove = (task: Task) =>
    startTransition(async () => {
      change({ id: task.id, gone: true })
      const form = new FormData()
      form.set('taskId', task.id)
      const result = await removeTaskAction({}, form)
      setError(result.ok ? '' : (result.message ?? 'Görev silinemedi.'))
    })

  return (
    <>
      <div aria-live="polite">{error && <p className="notice bad">{error}</p>}</div>
      <div className="board">
        {COLUMNS.map(([status, label], column) => {
          const list = shown.filter((t) => t.status === status)
          return (
            <section key={status} aria-label={label}><header className="row between"><h3>{label}</h3><span className="soft num">{list.length}</span></header>
              {list.map((t) => {
                const who = members.find((m) => m.id === t.assigneeId)
                return (
                  <article key={t.id} className={status === 'DONE' ? 'done' : ''}><p>{t.title}</p>
                    {!editable ? <span className="soft small">{who?.name ?? 'Kimse almadı'}</span> : (
                      <>
                        <select aria-label={`${t.title}: sorumlu`} value={t.assigneeId ?? ''} onChange={(e) => send(t, { assigneeId: e.target.value || null })}><option value="">Kimse almadı</option>{members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select>
                        <div className="row between">
                          <span className="row">
                            {column > 0 && <button type="button" className="btn ghost sm" onClick={() => send(t, { status: COLUMNS[column - 1]![0] })}>Geri al</button>}
                            {column < 2 && <button type="button" className="btn leaf sm" onClick={() => send(t, { status: COLUMNS[column + 1]![0] })}>{column ? 'Bitir' : 'Başla'}</button>}
                          </span>
                          <button type="button" className="icon" aria-label={`${t.title}: sil`} onClick={() => remove(t)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg></button>
                        </div>
                      </>
                    )}
                  </article>
                )
              })}
              {!list.length && <p className="soft small">Burada görev yok.</p>}
            </section>
          )
        })}
      </div>
    </>
  )
}
