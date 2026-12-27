import type { ReactNode } from 'react'
import { phaseLabel } from '@/modules/event/service'
import { Tabs } from '@/ui/tabs'
import { loadCamp, type CampParams } from './data'

export default async function CampLayout({ children, params }: CampParams & { children: ReactNode }) {
  const { event, role } = await loadCamp((await params).eventId)
  const base = `/panel/egitim/${event.id}`
  return (
    <>
      <div className="row"><h1>{event.name}</h1><span className="tag">{phaseLabel(event)}</span></div>
      <Tabs label="Kamp" items={[{ href: base, label: 'Program' }, { href: `${base}/devam`, label: role === 'join' ? 'Devam durumum' : 'Devam' }, ...(role === 'manage' ? [{ href: `${base}/hakedis`, label: 'Hakediş ve maliyet' }] : [])]} />
      {children}
    </>
  )
}
