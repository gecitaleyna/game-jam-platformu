import type { Metadata } from 'next'
import { parseTheme } from '@/modules/event/theme'
import { ImagePicker, ThemeForm } from '@/ui/theme-form'
import { loadEvent, type Params } from '../data'

export const metadata: Metadata = { title: 'Etkinlik görünümü' }

export default async function Look({ params }: Params) {
  const e = await loadEvent((await params).id)
  const locked = e.status === 'ARCHIVED'
  return (
    <>
      <section className="card stack"><h2>Görseller</h2>
        <div className="grid2"><ImagePicker eventId={e.id} slot="logo" label="Logo" current={e.logoId} locked={locked} /><ImagePicker eventId={e.id} slot="cover" label="Kapak" current={e.coverId} locked={locked} /></div>
      </section>
      <ThemeForm key={e.coverId ?? 'kapaksiz'} eventId={e.id} theme={parseTheme(e.theme)} name={e.name} hasCover={!!e.coverId} locked={locked} />
    </>
  )
}
