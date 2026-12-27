import type { Metadata } from 'next'
import Link from 'next/link'
import { allowLateAction, publishAction, publishAllAction } from '@/modules/game/actions'
import { listSubmissions } from '@/modules/game/games'
import { requirePageUser } from '@/server/session'
import { ActionForm, ConfirmButton, Field, Submit } from '@/ui/form'
import { dayTime } from '@/ui/format'
import { loadEvent, type Params } from '../data'

export const metadata: Metadata = { title: 'Oyunlar' }

export default async function Games({ params }: Params) {
  const e = await loadEvent((await params).id)
  const teams = await listSubmissions(await requirePageUser(), e.id)
  const now = new Date()
  const open = e.status === 'PUBLISHED'
  if (!teams.length) return <div className="card empty"><h2>Henüz takım yok</h2><p className="soft">Takımlar açıklanınca teslimleri burada görürsün.</p></div>
  const ready = teams.filter((t) => t.game?.finalVersionId && !t.game.publishedAt && t.deadline < now)
  const late = teams.filter((t) => !t.game?.publishedAt && !t.game?._count.reviews)
  return (
    <>
      <section className="card stack"><div className="row between"><h2>Teslimler</h2>{open && ready.length > 0 && <ActionForm action={publishAllAction}><input type="hidden" name="eventId" value={e.id} /><ConfirmButton title="Hazır oyunları yayınlayalım mı?" text={`${ready.length} oyun herkese açılır. Önce tek tek incelemek istersen adına tıkla.`} confirm="Hepsini yayınla">Hazır {ready.length} oyunu yayınla</ConfirmButton></ActionForm>}</div>
        <p className="soft">{e.jamEnds > now ? `Teslim ${dayTime(e.jamEnds)} tarihinde kapanıyor. Oyunlar ondan sonra yayınlanabilir.` : <>Yayınlanan oyunlar <Link href={`/etkinlik/${e.slug}/oyunlar`}>etkinliğin oyun sayfasında</Link> görünür.</>}</p>
        <div className="scroll"><table className="cardtable"><thead><tr><th>Takım</th><th>Oyun</th><th>Teslim</th><th>Durum</th><th>İşlem</th></tr></thead><tbody>
          {teams.map((t) => {
            const v = t.game?.finalVersion
            return <tr key={t.id}><td><b>{t.name}</b></td>
              <td>{t.game ? <Link href={`/panel/etkinlikler/${e.id}/oyunlar/${t.game.id}`}>{t.game.title}</Link> : <span className="soft">Sayfa açılmadı</span>}</td>
              <td>{v ? <>{v.number}. sürüm<br /><span className="soft small">{dayTime(v.submittedAt)}</span></> : <span className="tag bad">Teslim yok</span>}</td>
              <td><span className={`tag ${t.game?.publishedAt ? 'ok' : t.deadline >= now ? '' : v ? 'warn' : 'bad'}`}>{t.game?.publishedAt ? 'Yayında' : t.deadline >= now ? 'Süresi var' : v ? 'Onay bekliyor' : 'Süre doldu'}</span>{t.lateUntil && <><br /><span className="soft small">Ek süre: {dayTime(t.lateUntil)}</span></>}</td>
              <td>{open && t.game && (t.game.publishedAt || (v && t.deadline < now)) && <ActionForm action={publishAction}><input type="hidden" name="gameId" value={t.game.id} /><input type="hidden" name="publish" value={t.game.publishedAt ? '0' : '1'} />{t.game.publishedAt ? <ConfirmButton className="btn ghost sm" title="Yayından alalım mı?" text={`“${t.game.title}” sayfası ziyaretçilere kapanır. Yeniden yayınlayabilirsin.`} confirm="Yayından al">Yayından al</ConfirmButton> : <Submit className="btn sm">Yayınla</Submit>}</ActionForm>}</td></tr>
          })}
        </tbody></table></div>
      </section>
      {open && e.jamEnds <= now && !e.resultsFinalizedAt && late.length > 0 && <section className="card"><details><summary>Bir takıma ek süre ver</summary>
        <ActionForm action={allowLateAction}><p className="soft">Yalnızca seçtiğin takım yeniden teslim edebilir. Jürinin değerlendirmeye başladığı oyuna ek süre verilemez.</p>
          <div className="grid2"><Field name="teamId" label="Takım" options={late.map((t) => ({ value: t.id, label: t.name }))} /><Field name="until" label="Yeni son tarih" type="datetime-local" /></div>
          <Field name="reason" label="Gerekçe" maxLength={300} help="Kayda geçer ve takıma gönderilir." /><div><Submit>Ek süre ver</Submit></div></ActionForm></details></section>}
    </>
  )
}
