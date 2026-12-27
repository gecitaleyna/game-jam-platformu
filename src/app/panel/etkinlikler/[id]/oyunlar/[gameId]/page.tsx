import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { z } from 'zod'
import { getManagedGame } from '@/modules/game/games'
import { requirePageUser } from '@/server/session'
import { dayTime } from '@/ui/format'
import { GameView } from '@/ui/game/game-view'
import { loadEvent } from '../../data'

export const metadata: Metadata = { title: 'Oyun incelemesi' }

export default async function ManagedGame({ params }: { params: Promise<{ id: string; gameId: string }> }) {
  const { id, gameId } = await params
  const e = await loadEvent(id)
  const game = z.uuid().safeParse(gameId).success ? await getManagedGame(await requirePageUser(), e.id, gameId) : null
  if (!game) notFound()
  return (
    <>
      <div className="stack tight"><Link href={`/panel/etkinlikler/${e.id}/oyunlar`}>Teslimlere dön</Link><h2 style={{ fontSize: 30 }}>{game.title}</h2><p className="soft">{game.team.name}. {game.finalVersion ? `${game.finalVersion.number}. sürüm, ${dayTime(game.finalVersion.submittedAt)}` : 'Henüz sürüm teslim edilmedi.'}</p></div>
      <GameView game={game} />
    </>
  )
}
