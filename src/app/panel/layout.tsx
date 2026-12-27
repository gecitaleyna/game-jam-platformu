import type { ReactNode } from 'react'
import { logoutAction } from '@/modules/auth/actions'
import { campRole } from '@/modules/camp/access'
import { unreadCount } from '@/modules/notify/inbox'
import { db } from '@/server/db'
import { can, eventScope, ROLE_LABEL } from '@/server/permissions'
import { requirePageUser } from '@/server/session'
import { Brand, ThemePicker } from '@/ui/chrome'
import { SideNav, type NavItem } from '@/ui/side-nav'

export default async function PanelLayout({ children }: { children: ReactNode }) {
  const user = await requirePageUser()
  const scope = eventScope(user.roles, 'application:read')
  const staff = scope === 'all' || scope.length > 0
  const waiting = staff ? await db.correctionRequest.count({ where: { status: 'PENDING', application: scope === 'all' ? {} : { eventId: { in: scope } } } }) : 0
  const camp = user.roles.some((r) => r.eventId && campRole(user.roles, r.eventId)) || can(user.roles, 'event:edit')
  const teaches = user.roles.some((r) => r.role === 'INSTRUCTOR' || r.role === 'ASSISTANT') || (await db.trainingStaff.count({ where: { userId: user.id } })) > 0
  const helps = user.roles.flatMap((r) => (r.eventId && (r.role === 'INSTRUCTOR' || r.role === 'ASSISTANT') ? [r.eventId] : []))
  const help = helps.length ? await db.supportRequest.count({ where: { eventId: { in: helps }, status: 'OPEN' } }) : 0
  // Yalnızca eğitmen ya da jüri olan kişinin başvuru sayfasıyla işi yoktur.
  const applicant = !user.roles.length || user.roles.some((r) => r.role === 'PARTICIPANT')
  const judge = user.roles.some((r) => r.role === 'JUDGE')
  const unread = await unreadCount(user.id)
  const certificates = await db.certificate.count({ where: { userId: user.id } })
  const items: NavItem[] = [
    { href: '/panel', label: 'Genel bakış' }, { href: '/panel/bildirimler', also: '/panel/duyurular', label: 'Bildirimler', count: unread, countLabel: 'okunmamış' },
    ...(staff ? [{ href: '/panel/basvurular', label: 'Başvurular', count: waiting }, { href: '/panel/secim', label: 'Aday seçimi' }, { href: '/panel/etkinlikler', label: 'Etkinlikler' }, { href: '/panel/istatistik', label: 'İstatistikler' }, { href: '/panel/denetim', label: 'Denetim kaydı' }] : applicant ? [{ href: '/panel/basvurum', label: 'Başvurum' }] : []),
    ...(camp ? [{ href: '/panel/egitim', label: 'Eğitimler' }, { href: '/panel/jam', label: 'Takım ve jam', count: help }] : []),
    ...(judge ? [{ href: '/panel/juri', label: 'Jüri' }] : []),
    ...(user.roles.length ? [{ href: '/panel/paylasim', label: 'Paylaşımlar' }] : []),
    ...(teaches ? [{ href: '/panel/hakedis', label: 'Hakedişim' }] : []),
    ...(certificates ? [{ href: '/panel/belgeler', label: 'Belgelerim' }] : []),
    ...(can(user.roles, 'user:manage') ? [{ href: '/panel/kullanicilar', label: 'Kullanıcılar' }, { href: '/panel/fakulteler', label: 'Fakülteler' }] : []),
    { href: '/panel/profil', label: 'Profil ve güvenlik' },
  ]
  const roles = [...new Set(user.roles.map((r) => ROLE_LABEL[r.role]))]
  return (
    <div className="shell">
      <aside className="side">
        <Brand />
        <SideNav items={items} />
        <div className="foot">
          <div className="who"><b>{user.name}</b><br /><span className="soft small">{roles.join(', ') || 'Başvuru sahibi'}</span></div>
          <div className="row"><ThemePicker /><form action={logoutAction}><button className="btn ghost sm">Çıkış</button></form></div>
        </div>
      </aside>
      <main className="main stack wide" id="icerik" style={{ alignContent: 'start' }}>{children}</main>
    </div>
  )
}
