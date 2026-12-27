import type { Metadata } from 'next'
import Link from 'next/link'
import { markAllReadAction, openNotificationAction } from '@/modules/notify/actions'
import { listNotifications, unreadCount } from '@/modules/notify/inbox'
import { requirePageUser } from '@/server/session'
import { Pager } from '@/ui/chrome'
import { ActionForm, Submit } from '@/ui/form'
import { dayTime } from '@/ui/format'
import { InboxTabs } from '@/ui/notify/inbox-tabs'

export const metadata: Metadata = { title: 'Bildirimler' }

export default async function Notifications({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requirePageUser()
  const q = await searchParams
  const unread = q.okunmamis === '1'
  const page = Math.max(1, Math.min(1000, Number.parseInt(q.sayfa ?? '1') || 1))
  const [{ rows, pages }, waiting] = await Promise.all([listNotifications(user.id, { unread, page }), unreadCount(user.id)])
  const href = (p: number, only = unread) => `/panel/bildirimler?${new URLSearchParams({ ...(only && { okunmamis: '1' }), ...(p > 1 && { sayfa: String(p) }) })}`
  return (
    <>
      <h1>Bildirimler</h1>
      <InboxTabs />
      <div className="row between">
        <div className="row"><Link className={`btn sm ${unread ? 'ghost' : 'leaf'}`} aria-current={unread ? undefined : 'true'} href={href(1, false)}>Hepsi</Link><Link className={`btn sm ${unread ? 'leaf' : 'ghost'}`} aria-current={unread ? 'true' : undefined} href={href(1, true)}>Okunmamış{waiting > 0 && ` (${waiting})`}</Link></div>
        {waiting > 0 && <ActionForm action={markAllReadAction}><Submit className="btn ghost sm">Hepsini okundu say</Submit></ActionForm>}
      </div>
      {rows.length ? (
        <div className="card inbox">{rows.map((n) => (
          <ActionForm action={openNotificationAction} key={n.id}>
            <input type="hidden" name="id" value={n.id} />
            <button className={n.readAt ? '' : 'new'}><b>{!n.readAt && <span className="sr">Okunmadı: </span>}{n.title}</b><span className="clip">{n.body}</span><span className="soft small">{n.event && `${n.event.name}, `}{dayTime(n.createdAt)}</span></button>
          </ActionForm>
        ))}</div>
      ) : <div className="card empty"><h2>{unread ? 'Okunmamış bildirimin yok' : 'Henüz bildirimin yok'}</h2><p className="soft">Başvurun, takımın ve etkinliklerinle ilgili gelişmeler burada birikir.</p></div>}
      <Pager page={page} pages={pages} href={(p) => href(p)} />
    </>
  )
}
