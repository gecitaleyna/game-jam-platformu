import type { Metadata } from 'next'
import Link from 'next/link'
import { listOwnCertificates } from '@/modules/certificate/certificates'
import { requirePageUser } from '@/server/session'
import { Seedling } from '@/ui/art'
import { dayYear } from '@/ui/format'

export const metadata: Metadata = { title: 'Belgelerim' }

export default async function OwnCertificates() {
  const list = await listOwnCertificates((await requirePageUser()).id)
  return (
    <>
      <h1>Belgelerim</h1>
      {!list.length && <div className="card empty"><Seedling /><h2>Henüz belgen yok</h2><p className="soft">Koşulları sağladığın etkinliğin sonuçları açıklanınca belgen burada görünür.</p></div>}
      <div className="grid2">{list.map((c) => (
        <article className="card certcard stack" key={c.id} style={{ '--cert': c.accent } as React.CSSProperties}>
          <div className="stack tight"><span className="soft small">{c.eventName}</span><h2>{c.title}</h2><p>{c.body}</p></div>
          {c.revokedAt && <p className="notice bad">Bu belge iptal edildi: {c.revokeReason}</p>}
          <span className="soft small num">{c.number}, {dayYear(c.issuedAt)}</span>
          <div className="row"><a className={`btn sm ${c.revokedAt ? 'ghost' : ''}`} href={`/api/belge/${c.id}`}>PDF indir</a><Link className="btn ghost sm" href={`/belge/${c.number}`}>Doğrulama sayfası</Link></div>
        </article>
      ))}</div>
    </>
  )
}
