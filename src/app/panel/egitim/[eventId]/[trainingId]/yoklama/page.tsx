import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { z } from 'zod'
import { closeAttendanceAction, closeCodeAction, openCodeAction } from '@/modules/camp/actions'
import { getRoll } from '@/modules/camp/attendance'
import { ATTENDANCE_LABEL, METHOD_LABEL } from '@/modules/camp/schema'
import { QrPanel } from '@/ui/camp/qr-panel'
import { Roll } from '@/ui/camp/roll'
import { ActionForm, ConfirmButton, Field, Submit } from '@/ui/form'
import { dayTime, time } from '@/ui/format'
import { loadCamp, type TrainingParams } from '../../data'

export const metadata: Metadata = { title: 'Yoklama' }

export default async function RollPage({ params }: TrainingParams) {
  const { eventId, trainingId } = await params
  const { user, event } = await loadCamp(eventId)
  const roll = z.uuid().safeParse(trainingId).success ? await getRoll(user, event.id, trainingId) : null
  if (!roll) notFound()
  const { training: t, rows, changes, open } = roll
  const now = Date.now()
  const id = <input type="hidden" name="trainingId" value={t.id} />
  const early = +t.startsAt - 30 * 60_000 > now
  const left = rows.filter((r) => !r.record).length
  const blocked = event.status === 'ARCHIVED' ? 'Arşivlenen etkinliğin yoklaması değiştirilemez.' : t.status === 'CANCELLED' ? 'Bu eğitim iptal edildi.' : early ? `Yoklama, eğitimden 30 dakika önce açılır (${dayTime(new Date(+t.startsAt - 30 * 60_000))}).` : null
  return (
    <>
      <div className="stack tight"><Link href={`/panel/egitim/${event.id}/${t.id}`}>Eğitime dön</Link>
        <div className="row"><h2 style={{ fontSize: 28 }}>{t.title}, yoklama</h2><span className={`tag ${t.attendanceClosedAt ? 'ok' : 'warn'}`}>{t.attendanceClosedAt ? 'Kapandı' : 'Açık'}</span></div>
        <p className="soft">{dayTime(t.startsAt)}, {t.location}</p>
      </div>
      {blocked ? <p className="notice">{blocked}</p> : (
        <div className="sidecol">
          <section className="card stack"><h2>Liste</h2><Roll trainingId={t.id} rows={rows.map((r) => ({ id: r.id, name: r.name, status: r.record?.status ?? null, note: r.record ? `${METHOD_LABEL[r.record.method]}, ${time(r.record.updatedAt)}` : '' }))} /></section>
          <div className="stack wide">
            {!t.attendanceClosedAt && +t.endsAt > now && (
              <section className="card stack"><h2>QR ile yoklama</h2>
                {open ? <><QrPanel trainingId={t.id} total={rows.length} /><ActionForm action={closeCodeAction}>{id}<Submit className="btn ghost sm">QR&apos;ı durdur</Submit></ActionForm></>
                  : <ActionForm action={openCodeAction}>{id}<p className="soft">Kod 30 saniyede bir değişir. {event.lateAfterMinutes} dakikadan sonra okutanlar geç sayılır.</p><Field name="minutes" label="Kaç dakika açık kalsın?" type="number" min={1} max={120} defaultValue="10" /><Submit>QR yoklamayı aç</Submit></ActionForm>}
              </section>
            )}
            {!t.attendanceClosedAt && +t.startsAt < now && (
              <section className="card stack"><h2>Yoklamayı kapat</h2><p className="soft">{left ? `Kaydı olmayan ${left} kişi “gelmedi” yazılır. ` : ''}Bu eğitim devam oranına katılır ve koşulun altında kalanlara e-posta gider.</p>
                <ActionForm action={closeAttendanceAction}>{id}<ConfirmButton className="btn leaf" title="Yoklamayı kapatalım mı?" text="Kapandıktan sonra QR açılamaz. Düzeltmeleri elle, gerekçesiyle yapabilirsin." confirm="Yoklamayı kapat">Yoklamayı kapat</ConfirmButton></ActionForm>
              </section>
            )}
            <section className="card stack"><h2>Değişiklikler</h2>
              {changes.length === 0 && <p className="soft">Kayıtlı yoklamada değişiklik yapılmadı.</p>}
              {changes.map((c) => <div key={c.id} className="stack tight"><span><b>{c.user.name}</b>: {ATTENDANCE_LABEL[c.before!]} yerine {ATTENDANCE_LABEL[c.after]}</span><span className="soft small">{c.actor?.name ?? 'Sistem'}, {dayTime(c.createdAt)}{c.reason && `. ${c.reason}`}</span></div>)}
            </section>
          </div>
        </div>
      )}
    </>
  )
}
