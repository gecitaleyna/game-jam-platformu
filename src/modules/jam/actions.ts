'use server'

import { revalidatePath } from 'next/cache'
import { formAction } from '@/server/action'
import { mailSoon } from '@/server/mail'
import { requireUser } from '@/server/session'
import { dayTime } from '@/ui/format'
import * as inputs from './inputs'
import * as jam from './jam'
import * as s from './schema'
import * as teams from './teams'
import * as work from './workspace'

const done = (message: string) => {
  revalidatePath('/', 'layout')
  mailSoon()
  return { message }
}

export const saveInputTypesAction = formAction(s.inputTypesSchema, async (v) => {
  await inputs.saveInputTypes(await requireUser(), v)
  return done('Girdi ayarları kaydedildi.')
})
export const saveMyInputsAction = formAction(s.myInputsSchema, async (v) => {
  const { missing } = await inputs.saveMyInputs(await requireUser(), v)
  return done(missing ? `Kaydedildi. ${missing} girdin eksik, son tarihe kadar tamamlayabilirsin.` : 'Kaydedildi. Bütün girdilerin tamam.')
})
export const remindInputsAction = formAction(s.eventIdSchema, async ({ eventId }) => {
  const count = await inputs.remindMissing(await requireUser(), eventId)
  return done(count ? `Eksiği olan ${count} kişiye hatırlatma gidiyor. Aynı gün ikinci kez gitmez.` : 'Eksiği olan kimse yok.')
})

export const saveTeamSettingsAction = formAction(s.teamSettingsSchema, async (v) => {
  await teams.saveTeamSettings(await requireUser(), v)
  return done('Dağılım kaydedildi. Takımları yeniden oluşturunca uygulanır.')
})
export const drawAction = formAction(s.drawSchema, async (v) => {
  const { number, outside } = await teams.createDraw(await requireUser(), v)
  return done(`${number}. deneme hazır.${outside ? ` ${outside} kişi takım dışında kaldı.` : ' Herkes bir takımda.'}`)
})
export const publishTeamsAction = formAction(s.eventIdSchema, async ({ eventId }) => {
  await teams.publishTeams(await requireUser(), eventId)
  return done('Takımlar açıklandı, herkese e-posta gidiyor.')
})
export const moveMemberAction = formAction(s.moveSchema, async (v) => {
  await teams.moveMember(await requireUser(), v)
  return done('Değişiklik kaydedildi.')
})
export const removeParticipantAction = formAction(s.leaveSchema, async (v) => {
  await teams.removeParticipant(await requireUser(), v)
  return done('Kişi etkinlikten çıkarıldı, erişimi kapandı.')
})
export const updateTeamAction = formAction(s.teamProfileSchema, async (v) => {
  await teams.updateTeam(await requireUser(), v)
  return done('Takım bilgileri kaydedildi.')
})

export const saveThemeAction = formAction(s.themeSchema, async (v) => {
  await jam.saveTheme(await requireUser(), v)
  return done(`Tema kaydedildi. ${dayTime(v.revealAt)} tarihinde kendiliğinden açılacak.`)
})
export const saveJamRulesAction = formAction(s.jamRulesSchema, async (v) => {
  await jam.saveJamRules(await requireUser(), v)
  return done('Jam kuralları kaydedildi.')
})
export const extendJamAction = formAction(s.extendSchema, async (v) => done(`Süre uzatıldı. Yeni bitiş: ${dayTime(await jam.extendJam(await requireUser(), v))}.`))

export const addTaskAction = formAction(s.taskSchema, async (v) => {
  await work.addTask(await requireUser(), v)
  return done('Görev eklendi.')
})
export const updateTaskAction = formAction(s.taskUpdateSchema, async (v) => {
  await work.updateTask(await requireUser(), v)
  return done('')
})
export const removeTaskAction = formAction(s.taskIdSchema, async ({ taskId }) => {
  await work.removeTask(await requireUser(), taskId)
  return done('')
})
export const addDevlogAction = formAction(s.devlogSchema, async (v) => {
  await work.addDevlog(await requireUser(), v)
  return done('Devlog kaydı eklendi.')
})
export const removeDevlogAction = formAction(s.devlogIdSchema, async ({ devlogId }) => {
  await work.removeDevlog(await requireUser(), devlogId)
  return done('Kayıt silindi.')
})
export const askSupportAction = formAction(s.supportSchema, async (v) => {
  await work.askSupport(await requireUser(), v)
  return done('Talebin eğitmenlere iletildi.')
})
export const claimSupportAction = formAction(s.supportIdSchema, async ({ requestId }) => {
  await work.claimSupport(await requireUser(), requestId)
  return done('Talebi üstlendin.')
})
export const replySupportAction = formAction(s.supportReplySchema, async (v) => {
  await work.replySupport(await requireUser(), v)
  return done('Yanıtın eklendi.')
})
export const resolveSupportAction = formAction(s.supportIdSchema, async ({ requestId }) => {
  await work.resolveSupport(await requireUser(), requestId)
  return done('Talep kapandı.')
})
