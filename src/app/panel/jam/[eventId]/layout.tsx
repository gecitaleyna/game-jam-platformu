import type { ReactNode } from 'react'
import { phaseLabel } from '@/modules/event/service'
import { myTeam } from '@/modules/jam/teams'
import { Tabs } from '@/ui/tabs'
import { loadCamp, type CampParams } from '../../egitim/[eventId]/data'

export default async function JamLayout({ children, params }: CampParams & { children: ReactNode }) {
  const { user, event, role } = await loadCamp((await params).eventId)
  const base = `/panel/jam/${event.id}`
  const team = role === 'join' ? await myTeam(user.id, event.id) : null
  return (
    <>
      <div className="row"><h1>{event.name}</h1><span className="tag">{phaseLabel(event)}</span></div>
      <Tabs label="Takım ve jam" items={[
        { href: base, label: 'Jam' },
        ...(role === 'join' ? [{ href: `${base}/girdiler`, label: 'Girdilerim' }] : []),
        ...(team ? [{ href: `${base}/takim/${team.id}`, label: 'Takımım' }, { href: `${base}/teslim`, label: 'Teslim' }] : []),
        { href: `${base}/takimlar`, label: 'Takımlar' },
        ...(role !== 'join' ? [{ href: `${base}/izleme`, label: 'İzleme' }, { href: `${base}/destek`, label: 'Destek talepleri' }] : []),
      ]} />
      {children}
    </>
  )
}
