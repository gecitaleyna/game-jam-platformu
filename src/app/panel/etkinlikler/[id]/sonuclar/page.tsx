import type { Metadata } from 'next'
import Link from 'next/link'
import { finalizeAction, reopenAction, voidVotesAction } from '@/modules/jury/actions'
import { TIE_LABEL } from '@/modules/jury/defaults'
import { previewResults } from '@/modules/jury/results'
import { getJuryBoard } from '@/modules/jury/reviews'
import { getVoteReport } from '@/modules/jury/votes'
import { requirePageUser } from '@/server/session'
import { ActionForm, ConfirmButton, Field } from '@/ui/form'
import { dayTime, points } from '@/ui/format'
import { loadEvent, type Params } from '../data'

export const metadata: Metadata = { title: 'Sonuçlar' }

export default async function Results({ params }: Params) {
  const e = await loadEvent((await params).id)
  const user = await requirePageUser()
  const [preview, board, votes] = await Promise.all([previewResults(user, e.id), getJuryBoard(user, e.id), getVoteReport(user, e.id)])
  const { rows, criteria } = preview!
  const missing = board!.missing.length
  const now = new Date()
  const final = e.resultsFinalizedAt
  const shown = final && e.resultsAt <= now
  if (!rows.length) return <div className="card empty"><h2>Sıralanacak oyun yok</h2><p className="soft">Oyunlar teslim edilip jüri puanlamaya başlayınca sıralama burada oluşur.</p></div>
  return (
    <>
      <section className="card stack"><div className="row between"><h2>{final ? 'Kesinleşen sıralama' : 'Geçici sıralama'}</h2><span className={`tag ${shown ? 'ok' : 'warn'}`}>{shown ? 'Açıklandı' : final ? `${dayTime(e.resultsAt)} tarihinde açıklanacak` : 'Yalnızca organizatör görür'}</span></div>
        <div className="scroll"><table><thead><tr><th>Sıra</th><th>Oyun</th><th>Puan</th>{criteria.map((c) => <th key={c.id}>{c.label}</th>)}<th>Onaylı jüri</th>{e.voteOpens && <th>Halk oyu</th>}</tr></thead><tbody>
          {rows.map((r) => <tr key={r.gameId}><td className="num">{r.judges ? r.rank : '-'}</td><td><b>{r.game.title}</b><br /><span className="soft small">{r.game.team.name}</span></td><td className="num"><b>{r.judges ? points(r.score) : '-'}</b></td>{criteria.map((c) => <td className="num" key={c.id}>{r.judges ? points(r.byCriterion[c.id]) : '-'}</td>)}<td className="num">{r.judges}</td>{e.voteOpens && <td className="num">{r.votes}</td>}</tr>)}
        </tbody></table></div>
        <p className="soft small">Her ölçüt 100 üzerinden gösterilir, ağırlıklarıyla toplanır ve jürilerin ortalaması alınır. Taslaklar sayılmaz. Eşitlikte: {TIE_LABEL[e.tieRule].toLocaleLowerCase('tr')}.</p>
        {final && e.resultsNote && <p className="notice">Eksik değerlendirmeyle kesinleştirildi: {e.resultsNote}</p>}
        {shown && <div><Link className="btn" href={`/etkinlik/${e.slug}/oyunlar`}>Kazananlar sayfasını aç</Link></div>}
        {e.status === 'PUBLISHED' && !final && <ActionForm action={finalizeAction}><input type="hidden" name="eventId" value={e.id} />
          {missing > 0 && <><p className="notice warn">{missing} değerlendirme eksik. <Link href={`/panel/etkinlikler/${e.id}/juri`}>Kimlerin eksiği var?</Link></p><Field name="note" label="Eksiklerle kesinleştirme gerekçesi" optional maxLength={300} help="Yalnızca eksikleri beklemeyeceksen yaz." /></>}
          <div><ConfirmButton title="Sonuçları kesinleştirelim mi?" text={e.resultsAt > now ? `Puanlar kilitlenir ve ${dayTime(e.resultsAt)} tarihinde herkese açılır. O ana kadar geri alabilirsin.` : 'Sonuç tarihi geçtiği için kazananlar hemen herkese açılır ve geri alınamaz.'} confirm="Kesinleştir">Sonuçları kesinleştir</ConfirmButton></div></ActionForm>}
        {final && !shown && <ActionForm action={reopenAction}><input type="hidden" name="eventId" value={e.id} /><ConfirmButton className="btn ghost" title="Kesinleştirmeyi geri alalım mı?" text="Sıralama silinir, jüri ve oylama ayarları yeniden açılır." confirm="Geri al">Kesinleştirmeyi geri al</ConfirmButton></ActionForm>}
      </section>
      {e.voteOpens && <section className="card stack"><h2>Halk oylaması</h2><p>{dayTime(e.voteOpens)} – {dayTime(e.voteCloses!)}. Geçerli {[...votes!.votes.values()].reduce((a, b) => a + b, 0)} oy{votes!.voided > 0 && `, sayım dışı ${votes!.voided} oy`}.</p>
        {votes!.clusters.length > 0 ? <><h3>Aynı ağdan gelen oylar</h3><p className="soft">Yurt veya kampüs ağı da yığılma yapar. Karar vermeden önce yeni açılmış hesap sayısına bak.</p>
          {votes!.clusters.map((c) => <div className="thread" key={c.gameId + c.ipHash}><span><b>{c.title}</b>: aynı ağdan {c.count} oy, {c.fresh} tanesi oylama sırasında açılmış hesap</span>
            {!final && e.status === 'PUBLISHED' && <details><summary className="small">Bu oyları sayım dışı bırak</summary><ActionForm action={voidVotesAction}><input type="hidden" name="gameId" value={c.gameId} /><input type="hidden" name="ipHash" value={c.ipHash} /><Field name="reason" label="Gerekçe" maxLength={300} /><div><ConfirmButton className="btn bad sm" title="Oyları sayım dışı bırakalım mı?" text={`${c.count} oy sayılmaz ve bu hesaplar yeniden oy veremez. Geri alınamaz.`} confirm="Sayım dışı bırak">Sayım dışı bırak</ConfirmButton></div></ActionForm></details>}</div>)}</> : <p className="soft">Aynı ağdan dikkat çekecek sayıda oy gelmedi.</p>}
      </section>}
    </>
  )
}
