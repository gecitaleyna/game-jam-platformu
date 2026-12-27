import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { z } from 'zod'
import { CATEGORY_LABEL } from '@/modules/application/schema'
import { generateListAction, inviteReservesAction, publishListAction, renewInvitationAction } from '@/modules/selection/actions'
import { getSelectionBoard } from '@/modules/selection/queries'
import { INVITE_LABEL, OUTCOME_LABEL } from '@/modules/selection/schema'
import { liveStatus } from '@/modules/selection/service'
import { can } from '@/server/permissions'
import { requirePageUser } from '@/server/session'
import { Seedling } from '@/ui/art'
import { ActionForm, ConfirmButton, Submit } from '@/ui/form'
import { dayTime, decimal, points } from '@/ui/format'

export const metadata: Metadata = { title: 'Aday seçimi' }
const TONE = { MAIN: 'ok', RESERVE: 'warn', REJECTED: '' } as const
const INVITE_TONE = { ACCEPTED: 'ok', PENDING: 'warn', DECLINED: 'bad', EXPIRED: 'bad' } as const

export default async function Board({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ kategori?: string }> }) {
  const user = await requirePageUser()
  const id = z.uuid().safeParse((await params).id)
  const board = id.success ? await getSelectionBoard(user.roles, user.id, id.data) : null
  if (!board) notFound()
  const { event, rows, mails } = board
  const category = (await searchParams).kategori === 'DESIGNER' ? 'DESIGNER' : 'PROGRAMMER'
  const shown = rows.filter((r) => r.category === category)
  const quota = { PROGRAMMER: event.programmerQuota, DESIGNER: event.designerQuota }
  const closed = event.applicationCloses <= new Date()
  const unscored = rows.filter((r) => !r.reviewCount).length
  const todo = rows.filter((r) => !r.mine).length
  const listed = rows.length > 0 && rows.every((r) => r.app.selection)
  const published = !!event.selectionPublishedAt
  const decide = can(user.roles, 'application:decide', event.id) && event.status === 'PUBLISHED'
  const beforeCamp = event.campStarts > new Date()
  const invites = (c: 'PROGRAMMER' | 'DESIGNER', s: string) => rows.filter((r) => r.category === c && r.app.invitation && liveStatus(r.app.invitation) === s).length
  const canCall = (['PROGRAMMER', 'DESIGNER'] as const).some((c) => invites(c, 'ACCEPTED') + invites(c, 'PENDING') < quota[c] && rows.some((r) => r.category === c && r.app.selection?.outcome === 'RESERVE' && !r.app.invitation))
  const hiddenId = <input type="hidden" name="eventId" value={event.id} />

  return (
    <>
      <div className="row between"><div className="stack tight"><h1>Aday seçimi</h1><p className="soft">{event.name}</p></div>
        <div className="row"><Link className="btn ghost sm" href={`/panel/etkinlikler/${event.id}/secim`}>Ölçütler</Link><Link className="btn ghost sm" href={`/panel/secim/${event.id}/epostalar`}>E-postalar{mails.FAILED ? ` (${mails.FAILED} hata)` : ''}</Link><a className="btn ghost sm" href={`/api/secim/${event.id}`}>Excel’e aktar</a></div>
      </div>

      <section className="card stack">
        {!published ? (
          <>
            <ol className="steps">
              <li className={unscored ? 'now' : 'done'}><b>1. Puanla</b>{unscored ? `${unscored} aday puan bekliyor` : 'Her adayın puanı var'}{todo > 0 && <><br /><span className="soft">Senin puanlamadığın: {todo}</span></>}</li>
              <li className={listed ? 'done' : !unscored && closed ? 'now' : ''}><b>2. Listeyi oluştur</b>{!closed ? `${dayTime(event.applicationCloses)} sonrasında` : listed ? 'Oluştu, gözden geçir' : 'Puan sırasına göre'}</li>
              <li className={listed ? 'now' : ''}><b>3. Sonuçları açıkla</b>Adaylara e-posta gider</li>
            </ol>
            {decide && closed && (
              <div className="row">
                <ActionForm action={generateListAction}>{hiddenId}<Submit className={listed ? 'btn ghost' : 'btn'}>{listed ? 'Listeyi yenile' : 'Listeyi oluştur'}</Submit></ActionForm>
                {listed && <ActionForm action={publishListAction}>{hiddenId}<ConfirmButton title="Sonuçları açıklayalım mı?" text={`${rows.filter((r) => r.app.selection?.outcome === 'MAIN').length} adaya davet, diğerlerine sonuç e-postası gider. Bundan sonra puanlar ve liste değiştirilemez.`} confirm="Açıkla">Sonuçları açıkla</ConfirmButton></ActionForm>}
              </div>
            )}
          </>
        ) : (
          <>
            <div className="grid2">{(['PROGRAMMER', 'DESIGNER'] as const).map((c) => {
              const accepted = invites(c, 'ACCEPTED')
              const waiting = invites(c, 'PENDING')
              const share = (n: number) => `${quota[c] ? (n / quota[c]) * 100 : 0}%`
              return <div className="stack tight" key={c}><div className="row between"><b>{CATEGORY_LABEL[c]}</b><span className="num">{accepted} / {quota[c]} onaylı</span></div><div className="meter" aria-hidden="true"><i style={{ width: share(accepted) }} /><i style={{ width: share(waiting) }} /></div><span className="soft small">{waiting} yanıt bekliyor, {Math.max(0, quota[c] - accepted - waiting)} yer boş</span></div>
            })}</div>
            <div className="row between"><span className="soft">Sonuçlar {dayTime(event.selectionPublishedAt!)} tarihinde açıklandı.{event.autoInvite && ' Boşalan yere sıradaki yedek kendiliğinden davet edilir.'}</span>
              {decide && beforeCamp && canCall && <ActionForm action={inviteReservesAction}>{hiddenId}<Submit className="btn leaf">Boş yerlere yedek çağır</Submit></ActionForm>}
            </div>
          </>
        )}
      </section>

      <nav className="tabs" aria-label="Kategori">{(['PROGRAMMER', 'DESIGNER'] as const).map((c) => <Link key={c} href={`?kategori=${c}`} aria-current={c === category ? 'page' : undefined}>{CATEGORY_LABEL[c]} ({rows.filter((r) => r.category === c).length})</Link>)}</nav>

      <section className="card">
        {shown.length === 0 ? <div className="empty"><Seedling /><h2>Bu kategoride başvuru yok</h2></div> : (
          <div className="scroll"><table className="cardtable">
            <thead><tr><th>Sıra</th><th>Aday</th><th>Sınıf</th><th>Ortalama</th><th>Puan</th><th>{published ? 'Katılım' : 'Liste'}</th><th><span className="sr">İşlem</span></th></tr></thead>
            <tbody>{shown.map((r) => {
              const { selection, invitation } = r.app
              const state = invitation && liveStatus(invitation)
              const bonus = [r.classBonus > 0 && 'sınıf önceliği', r.rejectedBonus > 0 && 'önceki ret'].filter(Boolean).join(', ')
              return (
                <tr key={r.id}>
                  <td className="num"><b>{r.hidden || !r.reviewCount ? '–' : r.rank}</b></td>
                  <td><b>{r.app.fullName ?? 'Bilgileri silindi'}</b><br /><span className="soft small">{r.app.department?.name}</span></td>
                  <td className="nowrap">{r.app.classYear}. sınıf</td>
                  <td className="num">{decimal(r.app.gpa)}</td>
                  <td>{r.hidden ? <span className="soft">Önce sen puanla</span> : r.reviewCount ? <><b className="num">{points(r.total)}</b><br /><span className="soft small">{r.reviewCount} puan{bonus && `, ${bonus}`}</span></> : <span className="soft">Puanlanmadı</span>}</td>
                  <td>{state ? <><span className={`tag ${INVITE_TONE[state]}`}>{INVITE_LABEL[state]}</span>{state === 'PENDING' && <><br /><span className="soft small">{dayTime(invitation.expiresAt)}</span></>}</> : selection ? <><span className={`tag ${TONE[selection.outcome]}`}>{OUTCOME_LABEL[selection.outcome]}</span>{selection.manual && <><br /><span className="soft small">Elle seçildi</span></>}</> : <span className="soft">–</span>}</td>
                  <td><div className="row">
                    <Link className="btn ghost sm" href={`/panel/basvurular/${r.id}`} aria-label={`${!published && !r.mine ? 'Puanla' : 'İncele'}: ${r.app.fullName}`}>{!published && !r.mine ? 'Puanla' : 'İncele'}</Link>
                    {decide && beforeCamp && invitation && (state === 'EXPIRED' || state === 'DECLINED') && <ActionForm action={renewInvitationAction}><input type="hidden" name="invitationId" value={invitation.id} /><Submit className="btn ghost sm">Yeniden davet et</Submit></ActionForm>}
                  </div></td>
                </tr>
              )
            })}</tbody>
          </table></div>
        )}
      </section>
    </>
  )
}
