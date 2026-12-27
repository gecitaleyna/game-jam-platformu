import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { retentionOverview } from '@/modules/privacy/retention'
import { ACTION_LABEL, GROUPS } from '@/modules/security/labels'
import { describeData, listLog, logFilterSchema } from '@/modules/security/log'
import { can } from '@/server/permissions'
import { storageUsage } from '@/server/quota'
import { requirePageUser } from '@/server/session'
import { Pager } from '@/ui/chrome'
import { dayTime, dayYear } from '@/ui/format'

export const metadata: Metadata = { title: 'Denetim kaydı' }

export default async function Log({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const user = await requirePageUser()
  const f = logFilterSchema.parse(await searchParams)
  const log = await listLog(user.roles, f)
  if (!log) notFound()
  const admin = can(user.roles, 'user:manage')
  const [keep, space] = admin ? await Promise.all([retentionOverview(), storageUsage()]) : [[], null]
  const { sayfa: _, ...active } = f
  const query = Object.fromEntries(Object.entries(active).filter(([, v]) => v)) as Record<string, string>
  const due = (d: Date) => (d <= new Date() ? 'Sıradaki temizlikte' : dayYear(d))
  const mb = (n: number) => Math.round(n / 1024 / 1024).toLocaleString('tr')
  return (
    <>
      <div className="row between"><h1>Denetim kaydı</h1><span className="soft num">{log.total.toLocaleString('tr')} kayıt</span></div>
      <form method="get" className="postfilters" role="search" key={JSON.stringify(query)}>
        <div className="field"><label htmlFor="d-etkinlik">Etkinlik</label><select id="d-etkinlik" name="etkinlik" defaultValue={f.etkinlik ?? ''}><option value="">Bütün etkinlikler</option>{log.events.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}</select></div>
        <div className="field"><label htmlFor="d-konu">Konu</label><select id="d-konu" name="konu" defaultValue={f.konu ?? ''}><option value="">Hepsi</option>{Object.entries(GROUPS).map(([id, g]) => <option key={id} value={id}>{g.label}</option>)}</select></div>
        <div className="field"><label htmlFor="d-kisi">İşlemi yapan</label><input id="d-kisi" name="kisi" type="search" maxLength={80} defaultValue={f.kisi ?? ''} /></div>
        <div className="field"><label htmlFor="d-gun">Gün</label><input id="d-gun" name="gun" type="date" defaultValue={f.gun ?? ''} /></div>
        <div className="row"><button className="btn leaf">Süz</button>{Object.keys(query).length > 0 && <Link href="/panel/denetim">Temizle</Link>}</div>
      </form>
      <section className="card">
        {log.rows.length === 0 ? <p className="empty">Bu süzgece uyan kayıt yok.</p> : (
          <ul className="log">{log.rows.map((r) => {
            const detail = describeData(r.data)
            return (
              <li key={r.id}>
                <time dateTime={r.createdAt.toISOString()} className="soft small num">{dayTime(r.createdAt)}</time>
                <div><b>{ACTION_LABEL[r.action] ?? r.action}</b>{r.target && <span>, {r.target}</span>}{detail && <><br /><span className="soft small">{detail}</span></>}</div>
                <div className="small">{r.actor?.name ?? 'Sistem'}{r.event && <><br /><span className="soft">{r.event.name}</span></>}</div>
              </li>
            )
          })}</ul>
        )}
      </section>
      <Pager page={f.sayfa} pages={log.pages} href={(n) => `?${new URLSearchParams({ ...query, sayfa: String(n) })}`} />
      <p className="soft small">Kayıtlar değiştirilemez ve iki yıl dolmadan silinemez.</p>
      {space && (
        <section className="card stack"><h2>Saklama süreleri</h2>
          <p className="soft">Süresi dolan veriler zamanlanmış işle kendiliğinden silinir. Süreyi etkinliğin genel ayarlarından değiştirebilirsin. Depoda {mb(space.total)} / {mb(space.limit)} MB kullanılıyor.</p>
          <div className="scroll"><table><thead><tr><th>Etkinlik</th><th>Transkript</th><th>Silinme tarihi</th><th>Başvuru bilgisi</th><th>Silinme tarihi</th></tr></thead>
            <tbody>{keep.map((k) => <tr key={k.id}><td>{k.name}</td><td className="num">{k.transcripts}</td><td className="num">{k.transcripts ? due(k.transcriptsUntil) : '–'}</td><td className="num">{k.personal}</td><td className="num">{k.personal ? due(k.personalUntil) : '–'}</td></tr>)}</tbody>
          </table></div>
        </section>
      )}
    </>
  )
}
