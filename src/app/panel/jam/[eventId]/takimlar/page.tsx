import type { Metadata } from 'next'
import Link from 'next/link'
import { CATEGORY_SHORT } from '@/modules/jam/schema'
import { listTeams } from '@/modules/jam/teams'
import { TeamMark } from '@/ui/jam/team-flower'
import { loadCamp, type CampParams } from '../../../egitim/[eventId]/data'

export const metadata: Metadata = { title: 'Takımlar' }

export default async function Teams({ params }: CampParams) {
  const { user, event, role } = await loadCamp((await params).eventId)
  const teams = event.teamsPublishedAt ? await listTeams(user, event.id) : []
  if (!teams.length) return <div className="card empty"><h2>Takımlar henüz açıklanmadı</h2><p className="soft">Açıklanınca e-posta alacaksın ve hepsini burada göreceksin.</p>{role === 'manage' && <Link className="btn" href={`/panel/etkinlikler/${event.id}/takimlar`}>Takımları oluştur</Link>}</div>
  return (
    <div className="teams">
      {teams.map((t) => (
        <section className="card stack" key={t.id}><div className="row"><TeamMark team={t} /><h2>{t.name}</h2></div>
          {t.profile && <p className="body">{t.profile}</p>}
          <ul className="plain">{t.members.map((m) => <li key={m.userId} className="row between"><span>{m.user.name}</span><span className="soft small">{CATEGORY_SHORT[m.category]}</span></li>)}</ul>
          {(role !== 'join' || t.members.some((m) => m.userId === user.id)) && <div><Link className="btn ghost sm" href={`/panel/jam/${event.id}/takim/${t.id}`}>Çalışma alanı</Link></div>}
        </section>
      ))}
    </div>
  )
}
