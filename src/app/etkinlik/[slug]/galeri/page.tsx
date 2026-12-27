import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { getPublicEvent } from '@/modules/event/service'
import { parseTheme, themeVars } from '@/modules/event/theme'
import { filterOptions, isMember, listPublicPosts } from '@/modules/social/posts'
import { filterSchema } from '@/modules/social/schema'
import { currentSession } from '@/server/session'
import { Pager, SiteHeader } from '@/ui/chrome'
import { day } from '@/ui/format'
import { filterHref, PostFilters } from '@/ui/social/filters'
import { Cover, Gallery } from '@/ui/social/media'
import { PhotoDialog } from '@/ui/social/photo-dialog'

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string>> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const event = await getPublicEvent((await params).slug)
  return event ? { title: `${event.name} fotoğrafları`, robots: { index: event.listed } } : {}
}

export default async function PublicGallery({ params, searchParams }: Props) {
  const event = await getPublicEvent((await params).slug)
  if (!event) notFound()
  const filters = { ...filterSchema.parse(await searchParams), kim: undefined, takim: undefined }
  const [list, options, session] = await Promise.all([listPublicPosts(event.id, filters), filterOptions(event.id, true), currentSession()])
  const base = `/etkinlik/${event.slug}/galeri`
  return (
    <div className="event" style={themeVars(parseTheme(event.theme))}>
      <SiteHeader />
      <main id="icerik" className="band"><div className="stack wide">
        <div className="row between"><div className="stack tight"><Link href={`/etkinlik/${event.slug}`}>{event.name}</Link><h1>Fotoğraflar</h1></div>{isMember(session?.user ?? null, event.id) && <Link className="btn" href={`/panel/paylasim/${event.id}`}>Etkinliğin bütün paylaşımları</Link>}</div>
        <PostFilters action={base} filters={filters} albums={options.albums} days={options.days} />
        {list.rows.length ? <div className="feed">{list.rows.map((p) => {
          const alt = p.caption.slice(0, 120) || `${p.author.name} paylaşımı`
          return (
            <article className="card post" key={p.id}>
              <PhotoDialog label={alt} cover={<Cover media={p.media} videoUrl={p.videoUrl} alt={alt} />}><Gallery media={p.media} videoUrl={p.videoUrl} alt={alt} />{p.caption && <p className="body">{p.caption}</p>}<span className="soft small">{p.author.name}, {day(p.createdAt)}</span></PhotoDialog>
              <div className="stack tight">{p.caption && <p className="clip">{p.caption}</p>}{(p.album || p.teams.length > 0) && <div className="row">{p.album && <span className="tag">{p.album.title}</span>}{p.teams.map((t) => <span className="tag" key={t.team.id}>{t.team.name}</span>)}</div>}<span className="soft small">{p.author.name}, {day(p.createdAt)}{p._count.likes > 0 && `, ${p._count.likes} beğeni`}</span></div>
            </article>
          )
        })}</div> : <div className="card empty"><h2>{filters.album || filters.gun ? 'Bu süzgece uyan fotoğraf yok' : 'Henüz herkese açık fotoğraf yok'}</h2><p className="soft">Katılımcıların herkese açtığı kareler burada görünür.</p></div>}
        <Pager page={filters.sayfa} pages={list.pages} href={(n) => filterHref(base, filters, n)} />
        <p className="soft small">Kaldırılmasını istediğin bir görsel varsa <a href={`mailto:${event.contactEmail}`}>{event.contactEmail}</a> adresine yaz.</p>
      </div></main>
    </div>
  )
}
