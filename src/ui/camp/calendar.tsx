import Link from 'next/link'
import type { CSSProperties } from 'react'
import { day, time, weekday } from '../format'

export type Lesson = { id: string; title: string; location: string; startsAt: Date; endsAt: Date; status: 'PLANNED' | 'CANCELLED'; mandatory: boolean; own: boolean }

const DAY = 86_400_000
const TR = 3 * 3_600_000
const dayNo = (d: Date) => Math.floor((d.getTime() + TR) / DAY)
const hourOf = (d: Date) => ((d.getTime() + TR) % DAY) / 3_600_000

/** Aynı saatteki eğitimleri yan yana dizer. Her küme kendi içinde sütunlara bölünür. */
function lanes(items: Lesson[]) {
  const out: { item: Lesson; lane: number; of: number }[] = []
  let cluster: { item: Lesson; lane: number }[] = []
  let ends: number[] = []
  const flush = () => { for (const c of cluster) out.push({ ...c, of: ends.length }); cluster = []; ends = [] }
  for (const item of items) {
    if (ends.length && ends.every((e) => e <= +item.startsAt)) flush()
    const free = ends.findIndex((e) => e <= +item.startsAt)
    const lane = free < 0 ? ends.length : free
    ends[lane] = +item.endsAt
    cluster.push({ item, lane })
  }
  flush()
  return out
}

/** Geniş ekranda saat çizelgesi, telefonda günlere ayrılmış liste. İkisi de aynı bağlantılardır. */
export function Calendar({ base, from, to, lessons }: { base: string; from: Date; to: Date; lessons: Lesson[] }) {
  const all = Array.from({ length: Math.min(60, dayNo(to) - dayNo(from) + 1) }, (_, i) => dayNo(from) + i)
  const days = all.length > 7 ? all.filter((d) => lessons.some((l) => dayNo(l.startsAt) === d)) : all
  const first = Math.floor(Math.min(9, ...lessons.map((l) => hourOf(l.startsAt))))
  const last = Math.ceil(Math.max(first + 6, ...lessons.map((l) => hourOf(l.startsAt) + (+l.endsAt - +l.startsAt) / 3_600_000)))
  const hours = Math.min(24, last) - first
  const today = dayNo(new Date())
  return (
    <div className="scroll">
      <div className="week" style={{ '--days': days.length, '--hours': hours } as CSSProperties}>
        <div className="hours num" aria-hidden="true">{Array.from({ length: hours }, (_, i) => <span key={i} style={{ top: i * 68 }}>{String(first + i).padStart(2, '0')}.00</span>)}</div>
        {days.map((d) => {
          const date = new Date(d * DAY)
          const items = lanes(lessons.filter((l) => dayNo(l.startsAt) === d))
          return (
            <section key={d} className={`day${d === today ? ' today' : ''}${items.length ? '' : ' none'}`}>
              <header><b>{day(date)}</b><span className="soft small">{d === today ? 'Bugün' : weekday(date)}</span></header>
              <div className="slots">
                {items.map(({ item: l, lane, of }) => (
                  <Link key={l.id} href={`${base}/${l.id}`} className={`lesson${l.status === 'CANCELLED' ? ' off' : l.own ? ' own' : ''}${l.mandatory ? '' : ' optional'}`} style={{ '--t': hourOf(l.startsAt) - first, '--h': Math.max(0.7, Math.min(24 - hourOf(l.startsAt), (+l.endsAt - +l.startsAt) / 3_600_000)), '--l': lane / of, '--w': 1 / of } as CSSProperties}>
                    <b>{l.title}</b>
                    <span className="num">{time(l.startsAt)}–{time(l.endsAt)}{l.status === 'CANCELLED' && ', iptal edildi'}</span>
                    <span>{l.location}</span>
                  </Link>
                ))}
              </div>
            </section>
          )
        })}
      </div>
    </div>
  )
}
