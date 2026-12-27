import type { Metadata } from 'next'
import Link from 'next/link'
import type { ReactNode } from 'react'
import { deleteAlbumAction, moderateAction, moderateCommentAction, saveAlbumAction, saveMediaSettingsAction } from '@/modules/social/actions'
import { getModeration } from '@/modules/social/moderation'
import { REPORT_LABEL } from '@/modules/social/schema'
import { requirePageUser } from '@/server/session'
import { ActionForm, Check, ConfirmButton, Field, Submit } from '@/ui/form'
import { dayTime } from '@/ui/format'
import { Cover, type Media } from '@/ui/social/media'
import { loadEvent, type Params } from '../data'

export const metadata: Metadata = { title: 'Paylaşımlar' }
type Item = { id: string; caption: string; videoUrl: string | null; createdAt: Date; author: { name: string }; media: Media[] }

const Decide = ({ id, to, className = 'btn sm', children }: { id: string; to: string; className?: string; children: string }) => <ActionForm action={moderateAction}><input type="hidden" name="postId" value={id} /><input type="hidden" name="decision" value={to} /><Submit className={className}>{children}</Submit></ActionForm>
const Remove = ({ id }: { id: string }) => <details><summary className="small">Kaldır</summary><ActionForm action={moderateAction}><input type="hidden" name="postId" value={id} /><input type="hidden" name="decision" value="HIDE" /><Field name="note" label="Paylaşan kişiye neden" maxLength={300} /><div><Submit className="btn bad sm">Paylaşımı kaldır</Submit></div></ActionForm></details>
const Row = ({ p, eventId, children }: { p: Item; eventId: string; children: ReactNode }) => (
  <article className="modrow"><Link href={`/panel/paylasim/${eventId}/${p.id}`} aria-label={`${p.author.name} paylaşımını aç`}><Cover media={p.media} videoUrl={p.videoUrl} alt={p.caption.slice(0, 120) || 'Paylaşım'} /></Link><div className="stack tight"><b>{p.author.name}</b>{p.caption && <p className="clip">{p.caption}</p>}<span className="soft small">{dayTime(p.createdAt)}</span>{children}</div></article>
)

export default async function Moderation({ params }: Params) {
  const e = await loadEvent((await params).id)
  const { reported, waiting, comments, hidden, albums } = (await getModeration(await requirePageUser(), e.id))!
  const open = e.status !== 'ARCHIVED'
  return (
    <div className="sidecol">
      <div className="stack wide">
        <section className="card stack"><div className="row between"><h2>Bildirilen içerik</h2>{reported.length + comments.length > 0 && <span className="tag warn num">{reported.length + comments.length} karar bekliyor</span>}</div>
          {!reported.length && !comments.length && <p className="soft">Bekleyen bildirim yok.</p>}
          {reported.map((p) => <Row key={p.id} p={p} eventId={e.id}>
            {p.status === 'REVIEW' && <div><span className="tag bad">Karar verilene kadar gizli</span></div>}
            <ul className="plain small">{p.reports.map((r) => <li key={r.id}><b>{REPORT_LABEL[r.reason]}</b>{r.note && `: ${r.note}`} <span className="soft">({r.reporter.name})</span></li>)}</ul>
            {open && <div className="row"><Decide id={p.id} to="KEEP" className="btn ghost sm">{p.status === 'REVIEW' ? 'Sorun yok, yeniden yayınla' : 'Sorun yok, yayında kalsın'}</Decide></div>}{open && <Remove id={p.id} />}
          </Row>)}
          {comments.map((c) => <article className="thread" key={c.id}><p className="body">{c.body}</p><span className="soft small">{c.author.name} yorumu, {dayTime(c.createdAt)}{c.hiddenAt && ', şu anda gizli'}</span><ul className="plain small">{c.reports.map((r) => <li key={r.id}><b>{REPORT_LABEL[r.reason]}</b>{r.note && `: ${r.note}`} <span className="soft">({r.reporter.name})</span></li>)}</ul>
            {open && <div className="row"><ActionForm action={moderateCommentAction}><input type="hidden" name="commentId" value={c.id} /><Submit className="btn ghost sm">Yayında kalsın</Submit></ActionForm><ActionForm action={moderateCommentAction}><input type="hidden" name="commentId" value={c.id} /><input type="hidden" name="hide" value="1" /><Submit className="btn bad sm">Yorumu kaldır</Submit></ActionForm></div>}</article>)}
        </section>
        <section className="card stack"><h2>Herkese açılmayı bekleyenler</h2>
          {!waiting.length && <p className="soft">{e.mediaApproval ? 'Onay bekleyen paylaşım yok.' : 'Onay kapalı; herkese açık paylaşımlar doğrudan yayınlanıyor.'}</p>}
          {waiting.map((p) => <Row key={p.id} p={p} eventId={e.id}>{open && <div className="row"><Decide id={p.id} to="APPROVE">Herkese aç</Decide><Decide id={p.id} to="KEEP_PRIVATE" className="btn ghost sm">Etkinlikte kalsın</Decide></div>}{open && <Remove id={p.id} />}</Row>)}
        </section>
        {hidden.length > 0 && <section className="card stack"><h2>Kaldırılanlar</h2>{hidden.map((p) => <Row key={p.id} p={p} eventId={e.id}><p className="small">Neden: {p.statusNote}</p>{open && <div className="row"><Decide id={p.id} to="KEEP" className="btn ghost sm">Geri getir</Decide></div>}</Row>)}</section>}
      </div>
      <div className="stack wide">
        <section className="card stack"><h2>Paylaşım duvarı</h2><p>Salondaki büyük ekranda aç. Yeni fotoğraflar kendiliğinden gelir, kaldırılanlar on saniye içinde düşer.</p><div><Link className="btn leaf" href={`/duvar/${e.id}`}>Duvarı aç</Link></div></section>
        <section className="card stack"><h2>Ayar</h2>{open ? <ActionForm action={saveMediaSettingsAction}><input type="hidden" name="eventId" value={e.id} /><Check name="mediaApproval" label="Herkese açık paylaşımları önce ben onaylayayım" defaultChecked={e.mediaApproval} /><div><Submit className="btn ghost sm">Kaydet</Submit></div></ActionForm> : <p className="soft">Arşivlenen etkinliğin ayarları kapalı.</p>}</section>
        <section className="card stack"><h2>Albümler</h2>
          {albums.map((a) => <div className="thread" key={a.id}><div className="row between"><b>{a.title}</b><span className="soft small num">{a._count.posts} paylaşım</span></div>{open && <details><summary className="small">Düzenle</summary><div className="stack"><ActionForm action={saveAlbumAction}><input type="hidden" name="eventId" value={e.id} /><input type="hidden" name="albumId" value={a.id} /><Field name="title" label="Adı" maxLength={60} defaultValue={a.title} /><div><Submit className="btn sm">Kaydet</Submit></div></ActionForm><ActionForm action={deleteAlbumAction}><input type="hidden" name="albumId" value={a.id} /><ConfirmButton className="btn ghost sm" title={`“${a.title}” silinsin mi?`} text="İçindeki paylaşımlar silinmez, albümsüz kalır." confirm="Albümü sil">Albümü sil</ConfirmButton></ActionForm></div></details>}</div>)}
          {open && <ActionForm action={saveAlbumAction}><input type="hidden" name="eventId" value={e.id} /><Field name="title" label="Yeni albüm" maxLength={60} /><div><Submit className="btn ghost sm">Albüm oluştur</Submit></div></ActionForm>}
        </section>
      </div>
    </div>
  )
}
