import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { createEventAction } from '@/modules/event/actions'
import { listManagedEvents } from '@/modules/event/admin'
import { eventScope } from '@/server/permissions'
import { requirePageUser } from '@/server/session'
import { ActionForm, Field, Submit } from '@/ui/form'

export const metadata: Metadata = { title: 'Yeni etkinlik' }

export default async function NewEvent() {
  const user = await requirePageUser()
  if (eventScope(user.roles, 'event:edit').length === 0) notFound()
  const events = await listManagedEvents(user.roles)
  return (
    <>
      <div className="stack tight"><Link href="/panel/etkinlikler">Etkinliklere dön</Link><h1>Yeni etkinlik</h1></div>
      <section className="card">
        <ActionForm action={createEventAction}>
          <div className="grid2"><Field name="name" label="Etkinlik adı" /><Field name="year" label="Yıl" type="number" defaultValue={String(new Date().getFullYear() + 1)} /></div>
          <Field name="sourceId" label="Ayarları kopyala" optional emptyLabel="Boş başla" options={events.map((e) => ({ value: e.id, label: `${e.name} (${e.year})` }))} help="Görünüm, tarihler, form, sorular ve ölçütler kopyalanır. Başvurular ve kişiler kopyalanmaz." />
          <div><Submit>Taslağı oluştur</Submit></div>
        </ActionForm>
      </section>
    </>
  )
}
