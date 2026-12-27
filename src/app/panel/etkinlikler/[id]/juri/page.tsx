import type { Metadata } from 'next'
import Link from 'next/link'
import { remindJudgesAction, saveAwardsAction, saveJuryCriteriaAction, saveVotingAction } from '@/modules/jury/actions'
import { TIE_LABEL } from '@/modules/jury/defaults'
import { getJuryBoard } from '@/modules/jury/reviews'
import { requirePageUser } from '@/server/session'
import { ActionForm, Field, Submit } from '@/ui/form'
import { localInput } from '@/ui/format'
import { AwardsEditor } from '@/ui/game/awards-editor'
import { ListEditor } from '@/ui/list-editor'
import { loadEvent, type Params } from '../data'

export const metadata: Metadata = { title: 'Jüri' }
const STATE = { SUBMITTED: ['ok', 'Onayladı'], DRAFT: ['warn', 'Taslak'] } as const

export default async function Jury({ params }: Params) {
  const e = await loadEvent((await params).id)
  const board = (await getJuryBoard(await requirePageUser(), e.id))!
  const { criteria, awards, judges, games, started, missing } = board
  const open = e.status !== 'ARCHIVED' && !e.resultsFinalizedAt
  return (
    <>
      {e.resultsFinalizedAt && <p className="notice">Sonuçlar kesinleştiği için jüri ayarları kapalı.</p>}
      <section className="card stack"><div className="row between"><h2>Değerlendirme takibi</h2>{games.length > 0 && judges.length > 0 && <span className={`tag num ${missing.length ? 'warn' : 'ok'}`}>{missing.length ? `${missing.length} değerlendirme eksik` : 'Hepsi tamam'}</span>}</div>
        {!judges.length ? <p>Bu etkinlikte jüri yok. <Link href={`/panel/etkinlikler/${e.id}/ekip`}>Ekip sekmesinden jüri ekle</Link></p> : !games.length ? <p className="soft">{judges.map((j) => j.name).join(', ')} atandı. Teslim edilen oyunlar burada görünecek.</p> : (
          <div className="scroll"><table className="matrix"><thead><tr><th>Oyun</th>{judges.map((j) => <th key={j.id}>{j.name}</th>)}</tr></thead><tbody>{games.map((g) => <tr key={g.id}><td><b>{g.title}</b></td>{judges.map((j) => {
            const own = g.team.members.some((m) => m.userId === j.id)
            const [tone, label] = STATE[g.reviews.find((r) => r.judgeId === j.id)?.status as keyof typeof STATE] ?? ['bad', 'Bekliyor']
            return <td key={j.id}>{own ? <span className="soft">Kendi takımı</span> : <span className={`tag ${tone}`}>{label}</span>}</td>
          })}</tr>)}</tbody></table></div>)}
        {open && missing.length > 0 && e.jamEnds < new Date() && <ActionForm action={remindJudgesAction}><input type="hidden" name="eventId" value={e.id} /><div><Submit className="btn ghost">Eksiği olanlara hatırlat</Submit></div></ActionForm>}
      </section>
      <section className="card stack"><h2>Ölçütler</h2><p className="soft">{started ? 'Değerlendirme başladığı için ölçütler donduruldu; bütün jüriler aynı ölçütlerle puanlıyor.' : 'Ağırlıkların toplamı 100 olmalı. İlk değerlendirme başlayınca ölçütler donar.'}</p>
        {started || !open ? <dl className="facts">{criteria.map((c) => <div key={c.id}><dt>{c.label}</dt><dd className="num">%{c.weight}, {c.min}-{c.max} puan</dd></div>)}</dl> : (
          <ActionForm action={saveJuryCriteriaAction}><input type="hidden" name="eventId" value={e.id} />
            <ListEditor key={criteria.map((c) => c.id).join()} itemLabel="Ölçüt" addLabel="Ölçüt ekle" sumOf={{ key: 'weight', target: 100, label: 'Toplam ağırlık' }} blank={{ label: '', help: '', min: '1', max: '10', weight: '' }} initial={criteria.map(({ id, label, help, min, max, weight }) => ({ id, label, help: help ?? '', min: String(min), max: String(max), weight: String(weight) }))}
              columns={[{ key: 'label', label: 'Adı', type: 'text', span: 6 }, { key: 'weight', label: 'Ağırlık (%)', type: 'number', span: 2 }, { key: 'min', label: 'En düşük', type: 'number', span: 2 }, { key: 'max', label: 'En yüksek', type: 'number', span: 2 }, { key: 'help', label: 'Jüriye açıklama', type: 'text', span: 12 }]} />
            <div><Submit>Ölçütleri kaydet</Submit></div></ActionForm>)}
      </section>
      <section className="card stack"><h2>Ödüller</h2>
        {open ? <ActionForm action={saveAwardsAction}><input type="hidden" name="eventId" value={e.id} /><AwardsEditor key={awards.map((a) => a.id).join()} criteria={criteria} games={games} initial={awards.map((a) => ({ name: a.name, kind: a.kind, place: a.place ? String(a.place) : '', criterionId: a.criterionId ?? '', gameId: a.gameId ?? '' }))} /><div><Submit>Ödülleri kaydet</Submit></div></ActionForm> : <p>{awards.map((a) => a.name).join(', ')}</p>}
      </section>
      {open && <section className="card stack"><h2>Eşitlik ve halk oylaması</h2>
        <ActionForm action={saveVotingAction}><input type="hidden" name="eventId" value={e.id} />
          <Field name="tieRule" label="Puanlar eşit çıkarsa" options={Object.entries(TIE_LABEL).map(([value, label]) => ({ value, label }))} defaultValue={e.tieRule} />
          <div className="grid2"><Field name="voteOpens" label="Oylama başlangıcı" type="datetime-local" optional defaultValue={e.voteOpens ? localInput(e.voteOpens) : ''} /><Field name="voteCloses" label="Oylama bitişi" type="datetime-local" optional defaultValue={e.voteCloses ? localInput(e.voteCloses) : ''} /></div>
          <p className="soft">İki tarihi de boş bırakırsan halk oylaması yapılmaz. Oylama jam bitince başlar, sonuç tarihinden önce biter.</p><div><Submit>Kaydet</Submit></div></ActionForm>
      </section>}
    </>
  )
}
