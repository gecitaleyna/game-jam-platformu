import { describe, expect, it } from 'vitest'
import { getApplicationFor } from '@/modules/application/queries'
import { decideCorrection, readFileFor, requestCorrection, saveDraft, submitApplication } from '@/modules/application/service'
import { db } from '@/server/db'
import { makeEvent, makeUser, validForm, winners } from './helpers'

async function submitted(eventOptions = {}) {
  const event = await makeEvent(eventOptions)
  const user = await makeUser()
  const form = await validForm(user, event.id)
  const id = await submitApplication(user, event.id, form)
  const organizer = await makeUser([{ role: 'ORGANIZER', eventId: event.id }])
  return { event, user, form, id, organizer }
}

describe('başvuru kilidi', () => {
  it('gönderilen başvuru değiştirilemez', async () => {
    const { event, user, form } = await submitted()
    await expect(submitApplication(user, event.id, { ...form, gpa: '4' })).rejects.toThrow('kilitli')
    await expect(saveDraft(user, event.id, { gpa: '4' })).rejects.toThrow('kilitli')
  })

  it('aynı anda gelen gönderimlerden yalnızca biri geçer', async () => {
    const event = await makeEvent()
    const user = await makeUser()
    const form = await validForm(user, event.id)
    expect(await winners(Array.from({ length: 6 }, () => submitApplication(user, event.id, form)))).toBe(1)
    expect(await db.applicationRevision.count({ where: { application: { eventId: event.id } } })).toBe(1)
    expect(await db.emailOutbox.count({ where: { recipient: user.email } })).toBe(1)
  })

  it('aynı öğrenci numarası iki hesaptan başvuramaz', async () => {
    const { event, form } = await submitted()
    const other = await makeUser()
    const otherForm = await validForm(other, event.id, { studentNo: form.studentNo })
    await expect(submitApplication(other, event.id, otherForm)).rejects.toThrow('zaten bir başvuru')
  })

  it('süre dışında başvuru kabul edilmez', async () => {
    const event = await makeEvent()
    const user = await makeUser()
    const form = await validForm(user, event.id)
    await db.event.update({ where: { id: event.id }, data: { applicationOpens: new Date(Date.now() - 9e8), applicationCloses: new Date(Date.now() - 1000) } })
    await expect(submitApplication(user, event.id, form)).rejects.toThrow('süresi')
  })

  it('eksik ve hatalı alanları tek tek bildirir', async () => {
    const event = await makeEvent()
    const user = await makeUser()
    const form = await validForm(user, event.id, { gpa: '4,5', phone: '123', alan_github: 'javascript:alert(1)' })
    await expect(submitApplication(user, event.id, form)).rejects.toMatchObject({
      fields: { gpa: expect.any(String), phone: expect.any(String), alan_github: expect.any(String) },
    })
  })
})

describe('düzeltme', () => {
  it('onayla bir kez açılır, sonra yeniden kilitlenir', async () => {
    const { event, user, form, id, organizer } = await submitted()
    await requestCorrection(user, id, 'Ortalamamı yanlış yazdım.')
    const request = await db.correctionRequest.findFirstOrThrow({ where: { applicationId: id } })
    await decideCorrection(organizer, request.id, 'APPROVED', '')
    await submitApplication(user, event.id, { ...form, gpa: '3,40' })
    const app = await db.application.findUniqueOrThrow({ where: { id }, include: { revisions: true } })
    expect(app.status).toBe('SUBMITTED')
    expect(app.gpa?.toString()).toBe('3.4')
    expect(app.revisions).toHaveLength(2)
    await expect(requestCorrection(user, id, 'Bir kez daha değiştireyim.')).rejects.toThrow('hakkını')
  })

  it('hatalı düzeltme önceki başvuruyu bozmaz', async () => {
    const { event, user, form, id, organizer } = await submitted()
    await requestCorrection(user, id, 'Telefonum değişti.')
    const request = await db.correctionRequest.findFirstOrThrow({ where: { applicationId: id } })
    await decideCorrection(organizer, request.id, 'APPROVED', '')
    await expect(submitApplication(user, event.id, { ...form, gpa: '9' })).rejects.toThrow()
    expect((await db.application.findUniqueOrThrow({ where: { id } })).gpa?.toString()).toBe('3.1')
  })

  it('eşzamanlı talep ve kararlarda tek kazanan olur', async () => {
    const { user, id, organizer } = await submitted()
    expect(await winners([1, 2, 3].map(() => requestCorrection(user, id, 'Telefonum değişti.')))).toBe(1)
    const request = await db.correctionRequest.findFirstOrThrow({ where: { applicationId: id } })
    expect(await winners([1, 2, 3].map(() => decideCorrection(organizer, request.id, 'APPROVED', '')))).toBe(1)
  })
})

describe('kaynak ve etkinlik yetkisi', () => {
  it('başkasının transkripti okunamaz, etkinliğin organizatörü okuyabilir', async () => {
    const { user, form, organizer } = await submitted()
    const otherEvent = await makeEvent()
    const stranger = await makeUser()
    const foreignOrganizer = await makeUser([{ role: 'ORGANIZER', eventId: otherEvent.id }])
    await expect(readFileFor(stranger, form.transcriptId)).rejects.toMatchObject({ status: 404 })
    await expect(readFileFor(foreignOrganizer, form.transcriptId)).rejects.toMatchObject({ status: 404 })
    expect((await readFileFor(user, form.transcriptId)).mime).toBe('application/pdf')
    expect((await readFileFor(organizer, form.transcriptId)).mime).toBe('application/pdf')
  })

  it('başkasının dosyası kendi başvurusuna eklenemez', async () => {
    const { event, form } = await submitted()
    const thief = await makeUser()
    const own = await validForm(thief, event.id)
    await expect(submitApplication(thief, event.id, { ...own, transcriptId: form.transcriptId })).rejects.toMatchObject({ fields: { transcriptId: expect.any(String) } })
  })

  it('başka etkinliğin organizatörü başvuruyu göremez ve karar veremez', async () => {
    const { user, id } = await submitted()
    const foreign = await makeUser([{ role: 'ORGANIZER', eventId: (await makeEvent()).id }])
    expect(await getApplicationFor(foreign.roles, id)).toBeNull()
    await requestCorrection(user, id, 'Telefonum değişti.')
    const request = await db.correctionRequest.findFirstOrThrow({ where: { applicationId: id } })
    await expect(decideCorrection(foreign, request.id, 'APPROVED', '')).rejects.toMatchObject({ status: 404 })
  })

  it('başkasının başvurusu için düzeltme istenemez', async () => {
    const { id } = await submitted()
    await expect(requestCorrection(await makeUser(), id, 'Bunu ben değiştireyim.')).rejects.toMatchObject({ status: 404 })
  })
})
