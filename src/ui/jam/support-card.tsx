import Link from 'next/link'
import { claimSupportAction, replySupportAction, resolveSupportAction } from '@/modules/jam/actions'
import { SUPPORT_LABEL, SUPPORT_TONE } from '@/modules/jam/schema'
import type { listSupport } from '@/modules/jam/workspace'
import { ActionForm, Field, Submit } from '../form'
import { dayTime } from '../format'

type Request = NonNullable<Awaited<ReturnType<typeof listSupport>>>[number]

/** staff: eğitmen ve organizatör görünümü; talebi üstlenebilir ve takıma gidebilir. */
export function SupportCard({ r, staff, editable = true }: { r: Request; staff: boolean; editable?: boolean }) {
  const open = editable && r.status !== 'RESOLVED'
  return (
    <article className="item">
      <div className="row between"><h3>{r.title}</h3><span className={`tag ${SUPPORT_TONE[r.status]}`}>{SUPPORT_LABEL[r.status]}</span></div>
      <p className="soft small">{staff && <><Link href={`/panel/jam/${r.eventId}/takim/${r.teamId}`}>{r.team.name}</Link>, </>}{r.createdBy.name}, {dayTime(r.createdAt)}{r.helper && `. İlgilenen: ${r.helper.name}`}{r.resolvedAt && `. Çözüldü: ${dayTime(r.resolvedAt)}`}</p>
      <p className="body">{r.body}</p>
      {r.messages.map((m) => <div className="thread" key={m.id}><span className="soft small">{m.author.name}, {dayTime(m.createdAt)}</span><p className="body">{m.body}</p></div>)}
      {open && (
        <>
          {/* Yanıt formu mesaj sayısı değişince boş hâliyle yenilenir */}
          <ActionForm action={replySupportAction}><input type="hidden" name="requestId" value={r.id} /><Field name="body" label="Yanıt yaz" rows={2} maxLength={2000} /><div><Submit className="btn sm">Gönder</Submit></div></ActionForm>
          <div className="row">
            {staff && r.status === 'OPEN' && <ActionForm action={claimSupportAction}><input type="hidden" name="requestId" value={r.id} /><Submit className="btn leaf sm">Üstlen</Submit></ActionForm>}
            <ActionForm action={resolveSupportAction}><input type="hidden" name="requestId" value={r.id} /><Submit className="btn ghost sm">Çözüldü olarak kapat</Submit></ActionForm>
          </div>
        </>
      )}
    </article>
  )
}
