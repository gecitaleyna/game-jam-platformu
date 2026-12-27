'use server'

import { revalidatePath } from 'next/cache'
import { formAction } from '@/server/action'
import { mailSoon } from '@/server/mail'
import { clientIp, requireUser } from '@/server/session'
import { dayTime } from '@/ui/format'
import * as results from './results'
import * as reviews from './reviews'
import * as s from './schema'
import * as votes from './votes'

const done = (message: string) => {
  revalidatePath('/', 'layout')
  mailSoon()
  return { message }
}

export const saveReviewAction = formAction(s.reviewSchema, async (v) => {
  await reviews.saveReview(await requireUser(), v)
  return done(v.submit ? 'Değerlendirmen onaylandı ve kilitlendi.' : 'Taslak kaydedildi. Yalnızca sen görüyorsun.')
})
export const remindJudgesAction = formAction(s.eventIdSchema, async ({ eventId }) => {
  const count = await reviews.remindJudges(await requireUser(), eventId)
  return done(count ? `${count} jüri üyesine hatırlatma gidiyor. Aynı gün ikinci kez gitmez.` : 'Bekleyen değerlendirme yok.')
})
export const saveJuryCriteriaAction = formAction(s.juryCriteriaSchema, async (v) => {
  await results.saveCriteria(await requireUser(), v)
  return done('Ölçütler kaydedildi.')
})
export const saveAwardsAction = formAction(s.awardsSchema, async (v) => {
  await results.saveAwards(await requireUser(), v)
  return done('Ödüller kaydedildi.')
})
export const saveVotingAction = formAction(s.votingSchema, async (v) => {
  await results.saveVoting(await requireUser(), v)
  return done('Oylama ayarları kaydedildi.')
})
export const finalizeAction = formAction(s.finalizeSchema, async (v) => {
  const at = await results.finalizeResults(await requireUser(), v)
  if (at <= new Date()) await results.runResultAnnouncements()
  return done(at > new Date() ? `Sonuçlar kesinleşti. ${dayTime(at)} tarihinde kendiliğinden açıklanacak.` : 'Sonuçlar kesinleşti ve açıklandı.')
})
export const reopenAction = formAction(s.eventIdSchema, async ({ eventId }) => {
  await results.reopenResults(await requireUser(), eventId)
  return done('Kesinleştirme geri alındı.')
})
export const voteAction = formAction(s.voteSchema, async ({ gameId }) => done(`Oyun kaydedildi: ${await votes.castVote(await requireUser(), gameId, await clientIp())}.`))
export const voidVotesAction = formAction(s.voidVotesSchema, async (v) => done(`${await votes.voidVotes(await requireUser(), v)} oy sayım dışı bırakıldı.`))
