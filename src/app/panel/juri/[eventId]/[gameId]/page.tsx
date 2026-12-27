import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { z } from 'zod'
import { saveReviewAction } from '@/modules/jury/actions'
import { getForJudge } from '@/modules/jury/reviews'
import { reviewScore } from '@/modules/jury/score'
import { requirePageUser } from '@/server/session'
import { ActionForm, Field } from '@/ui/form'
import { dayTime, points } from '@/ui/format'
import { GameView } from '@/ui/game/game-view'
import { ScoreInput } from '@/ui/score-input'
import { ReviewButtons } from '@/ui/game/review-buttons'

export const metadata: Metadata = { title: 'Değerlendirme' }

export default async function JuryGame({ params }: { params: Promise<{ eventId: string; gameId: string }> }) {
  const { eventId, gameId } = await params
  const user = await requirePageUser()
  const game = z.uuid().safeParse(gameId).success ? await getForJudge(user, gameId) : null
  if (!game || game.eventId !== eventId) notFound()
  const mine = game.reviews[0]
  const criteria = game.event.juryCriteria
  const locked = mine?.status === 'SUBMITTED'
  const closed = !!game.event.resultsFinalizedAt || game.event.status !== 'PUBLISHED'
  const value = (id: string) => mine?.scores.find((s) => s.criterionId === id)?.value
  return (
    <>
      <div className="stack tight"><Link href={`/panel/juri/${eventId}`}>Oyunlara dön</Link><h1>{game.title}</h1><p className="soft">{game.team.name}, {game.genre}. Teslim edilen {game.finalVersion!.number}. sürüm, {dayTime(game.finalVersion!.submittedAt)}</p></div>
      <GameView game={game} />
      <section className="card stack"><div className="row between"><h2>Değerlendirmen</h2>{mine && <span className={`tag ${locked ? 'ok' : 'warn'}`}>{locked ? `Onaylandı, ${dayTime(mine.submittedAt!)}` : 'Taslak'}</span>}</div>
        {locked ? <><dl className="facts">{criteria.map((c) => <div key={c.id}><dt>{c.label}, %{c.weight}</dt><dd className="num">{value(c.id)} / {c.max}</dd></div>)}<div><dt>Ağırlıklı puan</dt><dd className="num">{points(reviewScore(mine.scores, criteria))} / 100</dd></div></dl><p className="body">{mine.feedback}</p></>
          : closed ? <p>Sonuçlar kesinleştiği için değerlendirme kapandı.</p> : (
            <ActionForm action={saveReviewAction}><input type="hidden" name="gameId" value={game.id} />
              {criteria.map((c) => <ScoreInput key={c.id} name={`puan_${c.id}`} label={c.label} help={c.help} weight={c.weight} min={c.min} max={c.max} value={value(c.id)} />)}
              <Field name="feedback" label="Takıma yazılı geri bildirim" rows={5} maxLength={4000} defaultValue={mine?.feedback} help="Sonuçlar açıklanınca takım, adın olmadan okur." />
              <ReviewButtons />
            </ActionForm>)}
      </section>
    </>
  )
}
