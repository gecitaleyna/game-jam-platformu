'use server'

import { revalidatePath } from 'next/cache'
import { formAction } from '@/server/action'
import { mailSoon } from '@/server/mail'
import { requireUser } from '@/server/session'
import { dayTime } from '@/ui/format'
import * as games from './games'
import * as s from './schema'

const done = (message: string) => {
  revalidatePath('/', 'layout')
  mailSoon()
  return { message }
}

export const saveGameAction = formAction(s.gameSchema, async (v) => {
  await games.saveGame(await requireUser(), v)
  return done('Oyun sayfası kaydedildi.')
})
export const removeShotAction = formAction(s.shotIdSchema, async ({ shotId }) => {
  await games.removeShot(await requireUser(), shotId)
  return done('Görsel kaldırıldı.')
})
export const chooseFinalAction = formAction(s.versionIdSchema, async ({ versionId }) => done(`Jüriye ${await games.chooseFinal(await requireUser(), versionId)}. sürüm gidecek.`))
export const publishAction = formAction(s.publishSchema, async ({ gameId, publish }) => {
  await games.setPublished(await requireUser(), gameId, publish)
  return done(publish ? 'Oyun yayında.' : 'Oyun yayından alındı.')
})
export const publishAllAction = formAction(s.publishAllSchema, async ({ eventId }) => done(`${await games.publishAll(await requireUser(), eventId)} oyun yayınlandı.`))
export const allowLateAction = formAction(s.lateSchema, async (v) => {
  await games.allowLate(await requireUser(), v)
  return done(`Takım ${dayTime(v.until)} tarihine kadar teslim edebilir.`)
})
