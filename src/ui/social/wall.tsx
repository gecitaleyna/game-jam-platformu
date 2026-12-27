'use client'

import { useEffect, useRef, useState } from 'react'
import type { WallPost } from '@/modules/social/moderation'

const SLIDE = 9_000
const REFRESH = 10_000
const src = (id: string) => `/api/paylasim/${id}`

/** Salondaki ekran: yeni gelen paylaşım sıranın önüne geçer, gizlenen bir sonraki yenilemede düşer. */
export function Wall({ eventId, name, initial, qr }: { eventId: string; name: string; initial: WallPost[]; qr: string }) {
  const [posts, setPosts] = useState(initial)
  const [now, setNow] = useState(initial[0]?.id)
  const [offline, setOffline] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const state = useRef({ posts, now, shown: new Set(initial.slice(0, 1).map((p) => p.id)), known: new Set(initial.map((p) => p.id)) })
  state.current.posts = posts
  state.current.now = now

  useEffect(() => {
    const load = async () => {
      try {
        const response = await fetch(`/api/duvar/${eventId}`, { cache: 'no-store' })
        if (!response.ok) throw new Error()
        setPosts((await response.json()) as WallPost[])
        setOffline(false)
      } catch { setOffline(true) }
    }
    const next = () => {
      const s = state.current
      if (!s.posts.length) return setNow(undefined)
      const fresh = s.posts.findLast((p) => !s.known.has(p.id))
      s.posts.forEach((p) => { if (p !== fresh && !s.known.has(p.id)) return; s.known.add(p.id) })
      let pick = fresh ?? s.posts.find((p) => !s.shown.has(p.id))
      if (!pick) { s.shown.clear(); pick = s.posts.find((p) => p.id !== s.now) ?? s.posts[0]! }
      s.shown.add(pick.id)
      setNow(pick.id)
    }
    const a = setInterval(load, REFRESH), b = setInterval(next, SLIDE)
    return () => { clearInterval(a); clearInterval(b) }
  }, [eventId])

  const current = posts.find((p) => p.id === now) ?? posts[0]
  const side = posts.filter((p) => p !== current).slice(0, 6)
  return (
    <div className="wall" ref={box}>
      <header><b>{name}</b><span className="live">{offline ? 'Bağlantı bekleniyor' : 'Canlı'}</span><button type="button" onClick={() => (document.fullscreenElement ? document.exitFullscreen() : box.current?.requestFullscreen())}>Tam ekran</button></header>
      {current ? (
        <figure key={current.id}>
          <img className="fill" src={src(current.images[0]!.thumb)} alt="" /><img className="main" src={src(current.images[0]!.id)} alt={current.caption || `${current.author} paylaşımı`} />
          <figcaption>{current.caption && <p>{current.caption}</p>}<span><b>{current.author}</b>{current.teams.length > 0 && `, ${current.teams.join(', ')}`}{current.likes > 0 && `, ${current.likes} beğeni`}</span></figcaption>
        </figure>
      ) : <figure className="none"><figcaption><p>İlk fotoğrafı sen paylaş</p><span>Kodu telefonunla okut.</span></figcaption></figure>}
      <aside>
        <ul>{side.map((p) => <li key={p.id}><img src={src(p.images[0]!.thumb)} alt={p.caption || `${p.author} paylaşımı`} /></li>)}</ul>
        <div className="share"><div dangerouslySetInnerHTML={{ __html: qr }} /><p><b>Sen de paylaş</b>Kodu okut, fotoğrafın bu ekrana gelsin.</p></div>
      </aside>
    </div>
  )
}
