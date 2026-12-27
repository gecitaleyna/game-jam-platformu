import type { Metadata } from 'next'
import Link from 'next/link'
import { z } from 'zod'
import { requestCorrectionAction } from '@/modules/application/actions'
import { STATUS_LABEL } from '@/modules/application/schema'
import { getOwnApplication } from '@/modules/application/service'
import { getFeaturedEvent, isApplicationOpen } from '@/modules/event/service'
import { db } from '@/server/db'
import { requirePageUser } from '@/server/session'
import { Seedling } from '@/ui/art'
import { ApplicationForm } from '@/ui/application-form'
import { ApplicationSummary } from '@/ui/application-summary'
import { ActionForm, Field, Submit } from '@/ui/form'
import { dayTime, decimal } from '@/ui/format'
import { ResultCard } from '@/ui/result-card'

export const metadata: Metadata = { title: 'Başvurum' }

type Search = { searchParams: Promise<{ etkinlik?: string }> }

export default async function MyApplication({ searchParams }: Search) {
  const user = await requirePageUser()
  const wanted = z.uuid().safeParse((await searchParams).etkinlik)
  const event = wanted.success ? await db.event.findFirst({ where: { id: wanted.data, status: { not: 'DRAFT' } } }) : await getFeaturedEvent()
  if (!event) return <div className="card empty"><Seedling /><h1>Açık başvuru yok</h1><Link href="/etkinlikler">Etkinliklere bak</Link></div>
  const open = isApplicationOpen(event)
  const [app, fields, faculties] = await Promise.all([
    getOwnApplication(user.id, event.id),
    db.formField.findMany({ where: { eventId: event.id, active: true }, orderBy: { position: 'asc' } }),
    db.faculty.findMany({ orderBy: { name: 'asc' }, include: { departments: { where: { active: true }, orderBy: { name: 'asc' } } } }),
  ])
  const status = app?.status ?? 'DRAFT'
  const editable = open && status !== 'SUBMITTED'
  const pending = app?.corrections.find((c) => c.status === 'PENDING')
  const rejected = !pending && app?.corrections[0]?.status === 'REJECTED' ? app.corrections[0] : null
  const used = app?.corrections.filter((c) => c.status === 'APPROVED').length ?? 0

  return (
    <>
      <div className="row between"><div className="stack tight"><h1>Başvurum</h1><p className="soft">{event.name}, son gün {dayTime(event.applicationCloses)}</p></div><span className={`tag ${status === 'SUBMITTED' ? 'ok' : 'warn'}`}>{app ? STATUS_LABEL[status] : 'Yeni'}</span></div>
      {!open && status === 'DRAFT' && <div className="card empty"><Seedling /><h2>Başvurular şu anda kapalı</h2><p>Gönderilmiş bir başvurun yok.</p></div>}
      {editable && (
        <>
          {status === 'CORRECTION' && <p className="notice warn">Başvurun bir kez düzeltmeye açıldı. Yeniden gönderince kilitlenir. Göndermezsen önceki başvurun geçerli kalır.</p>}
          <ApplicationForm
            eventId={event.id}
            autosave={status === 'DRAFT'}
            fields={fields.map(({ key, label, help, type, required, options }) => ({ key, label, help, type, required, options }))}
            departments={faculties.flatMap((f) => f.departments.map((d) => ({ value: d.id, label: d.name, group: f.name })))}
            transcript={app?.transcript ?? null}
            initial={{
              fullName: app?.fullName ?? user.name, studentNo: app?.studentNo ?? '', phone: app?.phone ?? '', departmentId: app?.departmentId ?? '',
              classYear: app?.classYear ? String(app.classYear) : '', gpa: decimal(app?.gpa), category: app?.category ?? '',
              ...Object.fromEntries(fields.map((f) => [`alan_${f.key}`, app?.answers.find((a) => a.fieldId === f.id)?.value ?? ''])),
            }}
          />
        </>
      )}
      {app && status !== 'DRAFT' && !editable && (
        <>
          <ResultCard event={event} selection={app.selection} invitation={app.invitation} />
          <p className="notice ok">Başvurun {dayTime(app.submittedAt!)} tarihinde alındı ve kilitlendi.</p>
          <ApplicationSummary app={{ ...app, answers: app.answers.map((a) => ({ label: fields.find((f) => f.id === a.fieldId)?.label ?? '', value: a.value })) }} />
          {!event.selectionPublishedAt && <section className="card stack">
            <h2>Bir hata mı fark ettin?</h2>
            {pending ? <p className="notice warn">Düzeltme talebin organizatör onayı bekliyor: “{pending.reason}”</p>
            : !open ? <p>Başvuru süresi bittiği için düzeltme yapılamaz.</p>
            : used >= event.correctionLimit ? <p>Düzeltme hakkını kullandın. Başvurun bu hâliyle değerlendirilecek.</p>
            : (
              <>
                {rejected && <p className="notice bad">Önceki talebin onaylanmadı.{rejected.decisionNote && ` Not: ${rejected.decisionNote}`}</p>}
                <p>Organizatör onaylarsa formun bir kez açılır. Neyi düzelteceğini yaz.</p>
                <ActionForm action={requestCorrectionAction}>
                  <input type="hidden" name="applicationId" value={app.id} />
                  <Field name="reason" label="Düzeltilecek bilgi" rows={3} />
                  <div><Submit className="btn leaf">Düzeltme talep et</Submit></div>
                </ActionForm>
              </>
            )}
          </section>}
        </>
      )}
    </>
  )
}
