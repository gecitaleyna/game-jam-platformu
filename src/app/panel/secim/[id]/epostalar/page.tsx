import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { z } from 'zod'
import { retryMailAction } from '@/modules/selection/actions'
import { listEventMails } from '@/modules/selection/queries'
import { can } from '@/server/permissions'
import { requirePageUser } from '@/server/session'
import { ActionForm, Submit } from '@/ui/form'
import { dayTime } from '@/ui/format'

export const metadata: Metadata = { title: 'E-posta durumu' }
const STATUS = { PENDING: ['Sırada', 'warn'], SENDING: ['Gönderiliyor', 'warn'], SENT: ['Gönderildi', 'ok'], FAILED: ['Gönderilemedi', 'bad'] } as const

export default async function Mails({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePageUser()
  const id = z.uuid().safeParse((await params).id)
  if (!id.success || !can(user.roles, 'application:decide', id.data)) notFound()
  const mails = await listEventMails(id.data)
  return (
    <>
      <div className="stack tight"><Link href={`/panel/secim/${id.data}`}>Aday seçimine dön</Link><h1>E-posta durumu</h1><p className="soft">Son 50 e-posta. Gönderilemeyen e-posta kabulü etkilemez, kendiliğinden yeniden denenir.</p></div>
      <section className="card">{mails.length === 0 ? <p className="empty">Henüz e-posta yok.</p> : (
        <div className="scroll"><table className="cardtable"><thead><tr><th>Alıcı</th><th>Konu</th><th>Durum</th><th>Zaman</th><th><span className="sr">İşlem</span></th></tr></thead>
          <tbody>{mails.map((m) => (
            <tr key={m.id}><td style={{ overflowWrap: 'anywhere' }}>{m.recipient}</td><td>{m.subject}</td><td><span className={`tag ${STATUS[m.status][1]}`}>{STATUS[m.status][0]}</span>{m.lastError && <><br /><span className="soft small">{m.attempts}. deneme: {m.lastError}</span></>}</td><td>{dayTime(m.sentAt ?? m.createdAt)}</td>
              <td>{(m.status === 'FAILED' || (m.status === 'PENDING' && m.attempts > 0)) && <ActionForm action={retryMailAction}><input type="hidden" name="eventId" value={id.data} /><input type="hidden" name="mailId" value={m.id} /><Submit className="btn ghost sm">Yeniden dene</Submit></ActionForm>}</td></tr>
          ))}</tbody></table></div>
      )}</section>
    </>
  )
}
