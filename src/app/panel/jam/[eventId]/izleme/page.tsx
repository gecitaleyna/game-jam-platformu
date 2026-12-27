import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { getProgress } from '@/modules/jam/jam'
import { dayTime } from '@/ui/format'
import { loadCamp, type CampParams } from '../../../egitim/[eventId]/data'

export const metadata: Metadata = { title: 'İzleme' }

export default async function Progress({ params }: CampParams) {
  const { user, event, role } = await loadCamp((await params).eventId)
  if (role === 'join') notFound()
  const teams = await getProgress(user, event.id)
  const now = Date.now()
  const running = now >= +event.jamStarts && now < +event.jamEnds
  // Jam sürerken 12 saattir hareket etmeyen takım uyarılır.
  const quiet = (t: (typeof teams)[number]) => running && now - Math.max(+t.activeAt, +event.jamStarts) > 12 * 3_600_000
  if (!teams.length) return <div className="card empty"><h2>İzlenecek takım yok</h2><p className="soft">Takımlar açıklanınca ilerlemeleri burada görünür.</p></div>
  return (
    <section className="card stack"><h2>Takımların ilerlemesi</h2>
      <div className="scroll"><table className="cardtable"><thead><tr><th>Takım</th><th>Görevler</th><th>Teslim</th><th>Son devlog</th><th>Depo</th><th>Açık destek</th><th>Son hareket</th></tr></thead><tbody>
        {teams.map((t) => (
          <tr key={t.id}><td><Link href={`/panel/jam/${event.id}/takim/${t.id}`}><b>{t.name}</b></Link><br /><span className="soft small">{t.members} üye</span></td>
            <td><div className="stack tight" style={{ minWidth: 120 }}><span className="num">{t.done} / {t.tasks}</span><div className="meter" role="img" aria-label={`${t.tasks} görevin ${t.done} tanesi bitti`}><i style={{ width: `${t.tasks ? (t.done / t.tasks) * 100 : 0}%` }} /></div></div></td>
            <td>{t.game?.finalVersion ? <><span className="tag ok">{t.game.finalVersion.number}. sürüm</span><br /><span className="soft small">{dayTime(t.game.finalVersion.submittedAt)}</span></> : <span className={`tag ${running ? '' : 'warn'}`}>{t.game ? 'Sayfa hazır, teslim yok' : 'Teslim yok'}</span>}</td>
            <td>{t.last ? <>{t.last.title}<br /><span className="soft small">{dayTime(t.last.createdAt)}, toplam {t.devlogs}</span></> : <span className="soft">Devlog yok</span>}</td>
            <td><span className={`tag ${t.repo ? 'ok' : 'warn'}`}>{t.repo ? 'Depo bağlı' : 'Depo yok'}</span></td>
            <td>{t.support ? <span className="tag warn">{t.support} açık talep</span> : <span className="soft">Talep yok</span>}</td>
            <td>{dayTime(t.activeAt)}{quiet(t) && <><br /><span className="tag bad">12 saattir sessiz</span></>}</td></tr>
        ))}
      </tbody></table></div>
    </section>
  )
}
