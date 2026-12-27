import type { Metadata } from 'next'
import { listTemplateEdits } from '@/modules/notify/mail-templates'
import { TEMPLATE_KEYS, templateOf } from '@/modules/notify/templates'
import { requirePageUser } from '@/server/session'
import { TemplateEditor } from '@/ui/notify/template-editor'
import { loadEvent, type Params } from '../data'

export const metadata: Metadata = { title: 'E-posta metinleri' }

export default async function MailTemplates({ params }: Params) {
  const e = await loadEvent((await params).id)
  const edits = new Map((await listTemplateEdits(await requirePageUser(), e.id)).map((t) => [t.key, t]))
  const groups = [...new Set(TEMPLATE_KEYS.map((k) => templateOf(k).group))]
  return (
    <>
      <p>Bu etkinliğin gönderdiği e-postalar ve panel bildirimleri bu metinlerle gider. Değiştirdiğin metin öteki etkinlikleri etkilemez.</p>
      {groups.map((g) => (
        <section className="card stack tight" key={g}><h2>{g}</h2>
          {TEMPLATE_KEYS.filter((k) => templateOf(k).group === g).map((k) => {
            const edit = edits.get(k)
            const { subject, body } = edit ?? templateOf(k)
            return <details key={k}><summary>{templateOf(k).label} {edit && <span className="tag ok">Değiştirildi</span>}</summary><TemplateEditor key={edit?.updatedAt.toISOString() ?? 'asil'} eventId={e.id} eventName={e.name} name={k} edited={!!edit} subject={subject} body={body} locked={e.status === 'ARCHIVED'} /></details>
          })}
        </section>
      ))}
    </>
  )
}
