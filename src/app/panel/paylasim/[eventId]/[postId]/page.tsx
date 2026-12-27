import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { z } from 'zod'
import { commentAction, deleteCommentAction, deletePostAction, editPostAction, untagAction } from '@/modules/social/actions'
import { filterOptions, getPost } from '@/modules/social/posts'
import { ActionForm, ConfirmButton, Field, Submit } from '@/ui/form'
import { dayTime } from '@/ui/format'
import { LikeButton } from '@/ui/social/like-button'
import { Gallery } from '@/ui/social/media'
import { ReportForm } from '@/ui/social/report-form'
import { loadFeed } from '../data'

export const metadata: Metadata = { title: 'Paylaşım' }

export default async function PostPage({ params }: { params: Promise<{ eventId: string; postId: string }> }) {
  const { eventId, postId } = await params
  const { user, event } = await loadFeed(eventId)
  const p = z.uuid().safeParse(postId).success ? await getPost(user, eventId, postId) : null
  if (!p) notFound()
  const own = p.authorId === user.id
  const open = event.status === 'PUBLISHED'
  const reported = new Set(p.reports.map((r) => r.commentId))
  const albums = own ? (await filterOptions(eventId, false)).albums : []
  return (
    <>
      <div className="stack tight"><Link href={`/panel/paylasim/${eventId}`}>Paylaşımlara dön</Link><h1>{p.author.name}</h1><span className="soft">{dayTime(p.createdAt)}, {p.visibility === 'EVENT' ? 'yalnızca etkinliktekiler görüyor' : p.approvedAt ? 'herkes görüyor' : 'herkese açılması onay bekliyor'}</span></div>
      {p.status !== 'VISIBLE' && <p className="notice bad">{p.status === 'REVIEW' ? 'Bu paylaşım bildirildi. Organizatör karar verene kadar başkaları göremez.' : `Organizatör bu paylaşımı kaldırdı. ${p.statusNote ?? ''}`}</p>}
      <div className="sidecol">
        <div className="stack"><Gallery media={p.media} videoUrl={p.videoUrl} alt={p.caption.slice(0, 120) || `${p.author.name} paylaşımı`} />{p.caption && <p className="body">{p.caption}</p>}</div>
        <div className="stack">
          <section className="card stack">
            <div className="row between"><LikeButton postId={p.id} on={p.likes.length > 0} count={p._count.likes} disabled={!open || p.status !== 'VISIBLE'} />{!own && open && (reported.has(null) ? <span className="soft small">Bildirdin</span> : <ReportForm postId={p.id} />)}</div>
            {(p.album || p.teams.length > 0 || p.people.length > 0) && <dl className="facts">{p.album && <div><dt>Albüm</dt><dd>{p.album.title}</dd></div>}{p.teams.length > 0 && <div><dt>Takım</dt><dd>{p.teams.map((t) => t.team.name).join(', ')}</dd></div>}{p.people.length > 0 && <div><dt>Etiketlenenler</dt><dd>{p.people.map((t) => t.user.name).join(', ')}</dd></div>}</dl>}
            {open && p.people.some((t) => t.user.id === user.id) && <ActionForm action={untagAction}><input type="hidden" name="postId" value={p.id} /><div><Submit className="btn ghost sm">Etiketimi kaldır</Submit></div></ActionForm>}
          </section>
          <section className="card stack" id="yorumlar"><h2>Yorumlar</h2>
            {!p.comments.length && <p className="soft">Henüz yorum yok.</p>}
            {p.comments.map((c) => (
              <div className="thread" key={c.id}><p className="body">{c.body}</p><div className="row between"><span className="soft small">{c.author.name}, {dayTime(c.createdAt)}</span>{open && (c.authorId === user.id ? <ActionForm action={deleteCommentAction}><input type="hidden" name="commentId" value={c.id} /><ConfirmButton className="linklike small" title="Yorumunu silelim mi?" text="Yorum herkesten kalkar ve geri getirilemez." confirm="Sil">Sil</ConfirmButton></ActionForm> : reported.has(c.id) ? <span className="soft small">Bildirdin</span> : <ReportForm postId={p.id} commentId={c.id} small />)}</div></div>
            ))}
            {open && p.status === 'VISIBLE' && <ActionForm action={commentAction}><input type="hidden" name="postId" value={p.id} /><Field name="body" label="Yorum yaz" rows={2} /><div><Submit className="btn sm">Gönder</Submit></div></ActionForm>}
          </section>
          {own && open && <section className="card"><details><summary>Paylaşımı düzenle veya sil</summary><div className="stack">
            {p.status === 'VISIBLE' && <ActionForm action={editPostAction}><input type="hidden" name="postId" value={p.id} />
              <Field name="caption" label="Açıklama" optional rows={3} defaultValue={p.caption} />
              <Field name="visibility" label="Kimler görsün?" defaultValue={p.visibility} options={[{ value: 'EVENT', label: 'Yalnızca etkinliktekiler' }, { value: 'PUBLIC', label: 'Herkes' }]} help={event.mediaApproval ? 'Herkese açık paylaşımın metni değişirse yeniden onay ister.' : undefined} />
              <Field name="albumId" label="Albüm" optional emptyLabel="Albümsüz" defaultValue={p.albumId ?? ''} options={albums.map((a) => ({ value: a.id, label: a.title }))} />
              <div><Submit className="btn sm">Kaydet</Submit></div></ActionForm>}
            <ActionForm action={deletePostAction}><input type="hidden" name="postId" value={p.id} /><ConfirmButton className="btn bad sm" title="Paylaşımı silelim mi?" text="Fotoğraflar, beğeniler ve yorumlar kalıcı olarak silinir." confirm="Kalıcı olarak sil">Paylaşımı sil</ConfirmButton></ActionForm>
          </div></details></section>}
        </div>
      </div>
    </>
  )
}
