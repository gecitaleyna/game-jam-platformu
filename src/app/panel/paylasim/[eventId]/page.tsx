import type { Metadata } from 'next'
import Link from 'next/link'
import { filterOptions, listPosts, mayPost, tagOptions } from '@/modules/social/posts'
import { filterSchema } from '@/modules/social/schema'
import { can } from '@/server/permissions'
import { Pager } from '@/ui/chrome'
import { dayTime } from '@/ui/format'
import { Composer } from '@/ui/social/composer'
import { filterHref, PostFilters } from '@/ui/social/filters'
import { LikeButton } from '@/ui/social/like-button'
import { Cover } from '@/ui/social/media'
import { loadFeed } from './data'

export const metadata: Metadata = { title: 'Paylaşımlar' }

export default async function Feed({ params, searchParams }: { params: Promise<{ eventId: string }>; searchParams: Promise<Record<string, string>> }) {
  const { user, event } = await loadFeed((await params).eventId)
  const filters = filterSchema.parse(await searchParams)
  const [list, options, tags] = await Promise.all([listPosts(user, event.id, filters), filterOptions(event.id, false), tagOptions(user, event.id)])
  const base = `/panel/paylasim/${event.id}`
  const open = event.status === 'PUBLISHED'
  const manager = can(user.roles, 'event:edit', event.id)
  return (
    <>
      <div className="row between"><div className="stack tight"><h1>Paylaşımlar</h1><span className="soft">{event.name}</span></div><div className="row"><Link className="btn ghost sm" href={`/etkinlik/${event.slug}/galeri`}>Herkese açık galeri</Link>{manager && <Link className="btn ghost sm" href={`/duvar/${event.id}`}>Paylaşım duvarı</Link>}</div></div>
      {open && mayPost(user, event.id) && <Composer eventId={event.id} albums={options.albums} people={tags.people} teams={tags.teams} approval={event.mediaApproval && !manager} />}
      <PostFilters action={base} filters={filters} albums={options.albums} days={options.days} teams={tags.teams} mine />
      {list!.rows.length ? <div className="feed">{list!.rows.map((p) => (
        <article className="card post" key={p.id}>
          <Link href={`${base}/${p.id}`} aria-label={`${p.author.name} paylaşımını aç`}><Cover media={p.media} videoUrl={p.videoUrl} alt={p.caption.slice(0, 120) || `${p.author.name} paylaşımı`} /></Link>
          <div className="stack tight">
            {p.caption && <p className="clip">{p.caption}</p>}
            {(p.teams.length > 0 || p.album) && <div className="row">{p.album && <span className="tag">{p.album.title}</span>}{p.teams.map((t) => <span className="tag" key={t.team.id}>{t.team.name}</span>)}</div>}
            {p.status !== 'VISIBLE' ? <span className="tag bad">{p.status === 'REVIEW' ? 'İnceleniyor, yalnızca sen görüyorsun' : 'Organizatör kaldırdı'}</span> : p.visibility === 'PUBLIC' && p.authorId === user.id && !p.approvedAt && <span className="tag warn">Herkese açılması onay bekliyor</span>}
            <span className="soft small">{p.author.name}, {dayTime(p.createdAt)}</span>
            <div className="row between"><LikeButton postId={p.id} on={p.likes.length > 0} count={p._count.likes} disabled={!open || p.status !== 'VISIBLE'} /><Link className="small" href={`${base}/${p.id}#yorumlar`}>{p._count.comments ? `${p._count.comments} yorum` : 'Yorum yaz'}</Link></div>
          </div>
        </article>
      ))}</div> : <div className="card empty"><h2>{filters.album || filters.gun || filters.takim || filters.kim ? 'Bu süzgece uyan paylaşım yok' : 'İlk anıyı sen ekle'}</h2><p className="soft">Kamptan ve jamdan fotoğraflar burada birikir.</p></div>}
      <Pager page={filters.sayfa} pages={list!.pages} href={(n) => filterHref(base, filters, n)} />
    </>
  )
}
