import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Suspense } from 'react'
import { z } from 'zod'
import { decideCorrectionAction } from '@/modules/application/actions'
import { githubLogin } from '@/modules/application/github'
import { getApplicationFor } from '@/modules/application/queries'
import { STATUS_LABEL } from '@/modules/application/schema'
import { can } from '@/server/permissions'
import { requirePageUser } from '@/server/session'
import { ApplicationSummary } from '@/ui/application-summary'
import { ActionForm, Field, Submit } from '@/ui/form'
import { dayTime } from '@/ui/format'
import { GithubCard } from '@/ui/github-card'
import { ReviewPanel } from '@/ui/review-panel'

export const metadata: Metadata = { title: 'Başvuru ayrıntısı' }

export default async function ApplicationDetail({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePageUser()
  const id = z.uuid().safeParse((await params).id)
  const app = id.success ? await getApplicationFor(user.roles, id.data) : null
  if (!app) notFound()
  const pending = app.corrections.find((c) => c.status === 'PENDING')
  const login = app.answers.map((a) => githubLogin(a.value)).find(Boolean)
  const decided = app.corrections.filter((c) => c.status !== 'PENDING')
  return (
    <>
      <div className="stack tight"><div className="row"><Link href="/panel/basvurular">Başvurulara dön</Link><Link href={`/panel/secim/${app.eventId}?kategori=${app.category}`}>Aday seçimine dön</Link></div><div className="row between"><h1>{app.fullName}</h1><span className={`tag ${app.status === 'SUBMITTED' ? 'ok' : 'warn'}`}>{STATUS_LABEL[app.status]}</span></div><p className="soft">{app.event.name}, {app.user.email}</p></div>
      {pending && can(user.roles, 'application:decide', app.eventId) && (
        <section className="card stack">
          <h2>Düzeltme talebi</h2><p className="notice warn">“{pending.reason}”</p>
          <p className="soft">Onaylarsan form bir kez açılır. Aday yeniden göndermezse bu başvuru geçerli kalır.</p>
          <ActionForm action={decideCorrectionAction}>
            <input type="hidden" name="requestId" value={pending.id} />
            <Field name="note" label="Adaya not" optional />
            <div className="row"><Submit className="btn leaf" name="decision" value="APPROVED">Düzeltmeye aç</Submit><Submit className="btn bad" name="decision" value="REJECTED">Reddet</Submit></div>
          </ActionForm>
        </section>
      )}
      <ApplicationSummary app={{ ...app, answers: app.answers.map((a) => ({ label: a.field.label, value: a.value })) }} />
      {login && <Suspense fallback={<section className="card"><p className="soft">GitHub bilgisi yükleniyor…</p></section>}><GithubCard login={login} /></Suspense>}
      {can(user.roles, 'application:decide', app.eventId) && <ReviewPanel userId={user.id} application={app} event={app.event} />}
      <section className="card stack tight"><h2>Geçmiş</h2>
        {app.revisions.map((r) => <div key={r.id} className="row between"><span>{r.number === 1 ? 'Başvuru gönderildi' : `Düzeltme gönderildi (sürüm ${r.number})`}</span><span className="soft">{dayTime(r.createdAt)}</span></div>)}
        {decided.map((c) => <div key={c.id} className="row between"><span>{c.status === 'APPROVED' ? 'Düzeltme onaylandı' : 'Düzeltme reddedildi'}, {c.decidedBy?.name}</span><span className="soft">{c.decidedAt && dayTime(c.decidedAt)}</span></div>)}
      </section>
    </>
  )
}
