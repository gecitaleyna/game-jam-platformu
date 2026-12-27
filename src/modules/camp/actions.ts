'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { formAction } from '@/server/action'
import { mailSoon } from '@/server/mail'
import { requireUser } from '@/server/session'
import * as attendance from './attendance'
import * as pay from './pay'
import * as s from './schema'
import * as team from './team'
import * as training from './training'

const done = (message: string) => {
  revalidatePath('/panel', 'layout')
  mailSoon()
  return { message }
}

export const saveTrainingAction = formAction(s.trainingSchema, async (input) => {
  const id = await training.saveTraining(await requireUser(), input)
  const result = done('Eğitim kaydedildi.')
  if (!input.trainingId) redirect(`/panel/egitim/${input.eventId}/${id}`)
  return result
})
export const trainingStatusAction = formAction(s.trainingStatusSchema, async ({ trainingId, status }) => {
  await training.setTrainingStatus(await requireUser(), trainingId, status)
  return done(status === 'CANCELLED' ? 'Eğitim iptal edildi, katılımcılara haber veriliyor.' : 'Eğitim yeniden programda.')
})
export const addMaterialAction = formAction(s.materialSchema, async (input) => {
  await training.addMaterial(await requireUser(), input)
  return done('Materyal eklendi.')
})
export const removeMaterialAction = formAction(s.materialIdSchema, async ({ materialId }) => {
  await training.removeMaterial(await requireUser(), materialId)
  return done('Materyal kaldırıldı.')
})
export const askAction = formAction(s.questionSchema, async (input) => {
  await training.askQuestion(await requireUser(), input)
  return done('Sorun eğitmene iletildi.')
})
export const answerAction = formAction(s.answerSchema, async (input) => {
  await training.answerQuestion(await requireUser(), input)
  return done('Yanıtın eklendi.')
})
export const removeQuestionAction = formAction(s.questionIdSchema, async ({ questionId }) => {
  await training.removeQuestion(await requireUser(), questionId)
  return done('Soru silindi.')
})
export const rateAction = formAction(s.ratingSchema, async (input) => {
  await training.rateTraining(await requireUser(), input)
  return done('Değerlendirmen kaydedildi.')
})

export const saveAttendanceAction = formAction(s.attendanceSchema, async (input) => {
  const count = await attendance.saveAttendance(await requireUser(), input)
  return done(count ? `${count} kişinin yoklaması kaydedildi.` : 'Değişen bir kayıt yok.')
})
export const openCodeAction = formAction(s.openCodeSchema, async ({ trainingId, minutes }) => {
  await attendance.openCode(await requireUser(), trainingId, minutes)
  return done('QR yoklama açıldı.')
})
export const closeCodeAction = formAction(s.trainingIdSchema, async ({ trainingId }) => {
  await attendance.closeCode(await requireUser(), trainingId)
  return done('QR yoklama durduruldu.')
})
export const closeAttendanceAction = formAction(s.trainingIdSchema, async ({ trainingId }) => {
  const { absent, warned } = await attendance.closeAttendance(await requireUser(), trainingId)
  return done(`Yoklama kapandı. ${absent} kişi gelmedi${warned ? `, ${warned} kişiye devam uyarısı gidiyor` : ''}.`)
})
export const checkInAction = formAction(s.checkInSchema, async ({ codeId, kod }) => {
  const result = await attendance.checkIn(await requireUser(), codeId, kod)
  return done(result.status === 'LATE' ? `“${result.title}” yoklaman alındı. Geç geldin olarak işlendi.` : `“${result.title}” yoklaman alındı. İyi dersler!`)
})
export const updateRulesAction = formAction(s.rulesSchema, async (input) => {
  await attendance.updateRules(await requireUser(), input)
  return done('Devam koşulu kaydedildi.')
})

export const addMemberAction = formAction(s.memberSchema, async (input) => {
  await team.addMember(await requireUser(), input)
  return done('Ekibe eklendi, e-posta gönderiliyor.')
})
export const removeMemberAction = formAction(s.memberIdSchema, async ({ assignmentId }) => {
  await team.removeMember(await requireUser(), assignmentId)
  return done('Ekipten çıkarıldı.')
})

export const saveRatesAction = formAction(s.ratesSchema, async (input) => {
  await pay.saveRates(await requireUser(), input)
  return done('Tarife kaydedildi. Onaylanmış hakedişler değişmedi.')
})
export const reportMinutesAction = formAction(s.reportSchema, async (input) => {
  await pay.reportMinutes(await requireUser(), input)
  return done('Süre kaydedildi, onay bekliyor.')
})
export const approveAction = formAction(s.approveSchema, async (input) => {
  await pay.approveEarning(await requireUser(), input)
  return done('Hakediş onaylandı.')
})
export const correctAction = formAction(s.correctSchema, async (input) => {
  await pay.correctEarning(await requireUser(), input)
  return done('Düzeltme kaydedildi.')
})
export const payAction = formAction(s.paySchema, async (input) => {
  await pay.markPaid(await requireUser(), input)
  return done('Ödeme kaydedildi.')
})
export const undoPayAction = formAction(s.undoPaySchema, async (input) => {
  await pay.undoPayment(await requireUser(), input)
  return done('Ödeme geri alındı.')
})
