import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { grantRoleAction, revokeRoleAction, setActiveAction } from '@/modules/user/actions'
import { listUsers } from '@/modules/user/service'
import { db } from '@/server/db'
import { can, ROLE_LABEL } from '@/server/permissions'
import { requirePageUser } from '@/server/session'
import { Pager } from '@/ui/chrome'
import { ActionForm, ConfirmButton, Field, Submit } from '@/ui/form'

export const metadata: Metadata = { title: 'Kullanıcılar' }
const STATUS = { ACTIVE: ['Etkin', 'ok'], PENDING: ['Doğrulanmadı', 'warn'], DISABLED: ['Kapalı', 'bad'] } as const

export default async function Users({ searchParams }: { searchParams: Promise<{ q?: string; sayfa?: string }> }) {
  const me = await requirePageUser()
  if (!can(me.roles, 'user:manage')) notFound()
  const params = await searchParams
  const q = typeof params.q === 'string' ? params.q.slice(0, 80) : undefined
  const page = Math.max(1, Math.min(10_000, Number(params.sayfa) || 1))
  const [{ rows, total, pages }, events] = await Promise.all([listUsers(q, Math.floor(page)), db.event.findMany({ select: { id: true, name: true }, orderBy: { applicationOpens: 'desc' } })])
  return (
    <>
      <div className="row between"><h1>Kullanıcılar</h1><span className="soft num">{total} kişi</span></div>
      <form method="get" className="row" role="search"><div style={{ flex: '1 1 260px' }}><Field name="q" label="Ad veya e-posta" type="search" defaultValue={q} /></div><button className="btn leaf" style={{ alignSelf: 'end' }}>Ara</button></form>
      <section className="card">
        {rows.length === 0 && <p className="empty">Bu aramaya uyan kişi yok.</p>}
        {rows.map((u) => (
          <details key={u.id}>
            <summary><span className="row between" style={{ display: 'inline-flex', width: 'calc(100% - 24px)' }}><span>{u.name} <span className="soft small">{u.email}</span></span><span className="row">{u.roles.length > 0 && <span className="tag">{[...new Set(u.roles.map((r) => ROLE_LABEL[r.role]))].join(', ')}</span>}<span className={`tag ${STATUS[u.status][1]}`}>{STATUS[u.status][0]}</span></span></span></summary>
            <div className="stack" style={{ paddingBottom: 22 }}>
              {u.roles.map((r) => (
                <ActionForm key={r.id} action={revokeRoleAction}><input type="hidden" name="assignmentId" value={r.id} /><div className="row between"><span><b>{ROLE_LABEL[r.role]}</b>, {r.event?.name ?? 'bütün sistem'}</span><ConfirmButton className="btn ghost sm" title="Rolü kaldıralım mı?" text={`${u.name} artık ${ROLE_LABEL[r.role].toLocaleLowerCase('tr')} yetkilerini kullanamaz.`} confirm="Rolü kaldır">Kaldır</ConfirmButton></div></ActionForm>
              ))}
              <ActionForm action={grantRoleAction}><input type="hidden" name="userId" value={u.id} />
                <div className="grid2"><Field name="role" label="Yeni rol" options={Object.entries(ROLE_LABEL).map(([value, label]) => ({ value, label }))} /><Field name="eventId" label="Etkinlik" options={events.map((e) => ({ value: e.id, label: e.name }))} help="Sistem yöneticisi için boş bırak." /></div>
                <div><Submit className="btn leaf sm">Rol ver</Submit></div>
              </ActionForm>
              {u.id !== me.id && u.status !== 'PENDING' && (
                <ActionForm action={setActiveAction}><input type="hidden" name="userId" value={u.id} /><input type="hidden" name="active" value={u.status === 'ACTIVE' ? '0' : '1'} />
                  <div>{u.status === 'ACTIVE' ? <ConfirmButton className="btn bad sm" title="Hesabı kapatalım mı?" text={`${u.name} giriş yapamaz ve açık oturumları hemen kapanır. Kayıtları silinmez.`} confirm="Hesabı kapat">Hesabı kapat</ConfirmButton> : <Submit className="btn ghost sm">Hesabı aç</Submit>}</div>
                </ActionForm>
              )}
            </div>
          </details>
        ))}
      </section>
      <Pager page={page} pages={pages} href={(n) => `?${new URLSearchParams({ ...(q ? { q } : {}), sayfa: String(n) })}`} />
    </>
  )
}
