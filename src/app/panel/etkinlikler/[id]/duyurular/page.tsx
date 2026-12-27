import type { Metadata } from 'next'
import { saveReminderAction, withdrawAnnouncementAction } from '@/modules/notify/actions'
import { listAnnouncements } from '@/modules/notify/announcements'
import { AUDIENCE_LABEL } from '@/modules/notify/schema'
import { requirePageUser } from '@/server/session'
import { ActionForm, ConfirmButton, Field, Submit } from '@/ui/form'
import { dayTime, localInput } from '@/ui/format'
import { AnnouncementForm } from '@/ui/notify/announcement-form'
import { loadEvent, type Params } from '../data'

export const metadata: Metadata = { title: 'Duyurular' }

export default async function EventAnnouncements({ params }: Params) {
  const e = await loadEvent((await params).id)
  const list = await listAnnouncements(await requirePageUser(), e.id)
  const open = e.status !== 'ARCHIVED'
  const now = new Date()
  return (
    <div className="sidecol">
      <div className="stack wide">
        {e.status === 'PUBLISHED' ? <section className="card stack"><h2>Yeni duyuru</h2><AnnouncementForm eventId={e.id} /></section> : e.status === 'DRAFT' && <p className="notice">Duyuru yazmak için önce etkinliği yayınla.</p>}
        <section className="card stack"><h2>Yazılan duyurular</h2>
          {!list.length && <p className="soft">Henüz duyuru yok.</p>}
          {list.map((a) => (
            <article className="thread" key={a.id}>
              <div className="row between"><h3>{a.title}</h3><span className={`tag ${a.withdrawnAt ? 'bad' : a.sentAt ? 'ok' : 'warn'}`}>{a.withdrawnAt ? 'Geri çekildi' : a.sentAt ? 'Gitti' : a.publishAt > now ? 'Planlandı' : 'Sırada'}</span></div>
              <p className="body">{a.body}</p>
              <span className="soft small">{a.audience.map((x) => AUDIENCE_LABEL[x]).join(', ')}. {dayTime(a.publishAt)}, {a.author.name}</span>
              {a.sentAt && !a.withdrawnAt && !a.total && <p className="small">Seçilen gruplarda kimse olmadığı için kimseye gitmedi.</p>}
              {a.sentAt && !a.withdrawnAt && a.total > 0 && <><div className="meter" role="img" aria-label={`${a.total} kişiden ${a.read} kişi okudu`}><i style={{ width: `${(a.read / a.total) * 100}%` }} /></div><span className="small num">{a.total} kişiden {a.read} kişi okudu</span></>}
              {open && !a.withdrawnAt && <div className="row">
                <ActionForm action={withdrawAnnouncementAction}><input type="hidden" name="announcementId" value={a.id} /><ConfirmButton className="btn ghost sm" title={a.sentAt ? 'Duyuruyu geri çekelim mi?' : 'Planlanan duyuruyu silelim mi?'} text={a.sentAt ? 'Panellerden ve etkinlik sayfasından kalkar. Gitmiş e-postalar geri alınamaz.' : 'Duyuru hiç gönderilmeyecek.'} confirm={a.sentAt ? 'Geri çek' : 'Sil'}>{a.sentAt ? 'Geri çek' : 'Sil'}</ConfirmButton></ActionForm>
              </div>}
              {!a.sentAt && !a.withdrawnAt && open && <details><summary className="small">Düzenle</summary><AnnouncementForm eventId={e.id} value={{ id: a.id, title: a.title, body: a.body, audience: a.audience, onEventPage: a.onEventPage, byMail: a.byMail, publishAt: localInput(a.publishAt) }} /></details>}
            </article>
          ))}
        </section>
      </div>
      <section className="card stack"><h2>Otomatik hatırlatmalar</h2>
        <p>Son tarihi yaklaşan işi bitmemiş kişilere bildirim ve e-posta gider:</p>
        <ul className="list small"><li>gönderilmemiş başvuru taslağı</li><li>yanıtlanmamış katılım daveti</li><li>yaklaşan eğitim</li><li>eksik yaratıcı girdi</li><li>teslim edilmemiş oyun (son üç saatte bir kez daha)</li><li>bekleyen jüri değerlendirmesi</li></ul>
        {open ? <ActionForm action={saveReminderAction}><input type="hidden" name="eventId" value={e.id} /><Field name="reminderHours" label="Son tarihten kaç saat önce?" type="number" min={0} max={168} help="0 yazarsan otomatik hatırlatma gitmez." defaultValue={String(e.reminderHours)} /><div><Submit className="btn ghost">Kaydet</Submit></div></ActionForm> : <p className="soft">{e.reminderHours} saat önce</p>}
      </section>
    </div>
  )
}
