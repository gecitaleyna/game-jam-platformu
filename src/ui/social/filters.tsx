import Link from 'next/link'
import type { Filters } from '@/modules/social/schema'
import { dayYear } from '../format'

/** Süzgeç düz bir GET formudur: adres paylaşılabilir, geri tuşu çalışır, betik kapalıyken de süzer. */
export function PostFilters({ action, filters, albums, days, teams, mine }: { action: string; filters: Filters; albums: { id: string; title: string }[]; days: string[]; teams?: { id: string; name: string }[]; mine?: boolean }) {
  const active = filters.album || filters.gun || filters.takim || filters.kim
  if (!albums.length && !days.length && !active) return null
  return (
    <form action={action} className="postfilters" key={JSON.stringify(filters)}>
      {mine && <div className="field"><label htmlFor="f-kim">Kimden</label><select id="f-kim" name="kim" defaultValue={filters.kim ?? ''}><option value="">Herkes</option><option value="ben">Benim paylaşımlarım</option><option value="etiket">Etiketlendiklerim</option></select></div>}
      <div className="field"><label htmlFor="f-album">Albüm</label><select id="f-album" name="album" defaultValue={filters.album ?? ''}><option value="">Hepsi</option>{albums.map((a) => <option key={a.id} value={a.id}>{a.title}</option>)}</select></div>
      <div className="field"><label htmlFor="f-gun">Gün</label><select id="f-gun" name="gun" defaultValue={filters.gun ?? ''}><option value="">Hepsi</option>{days.map((d) => <option key={d} value={d}>{dayYear(new Date(`${d}T12:00:00+03:00`))}</option>)}</select></div>
      {!!teams?.length && <div className="field"><label htmlFor="f-takim">Takım</label><select id="f-takim" name="takim" defaultValue={filters.takim ?? ''}><option value="">Hepsi</option>{teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></div>}
      <div className="row"><button className="btn ghost">Süz</button>{active && <Link href={action}>Temizle</Link>}</div>
    </form>
  )
}
export const filterHref = (base: string, f: Filters, page: number) => {
  const q = new URLSearchParams(Object.entries({ ...f, sayfa: page > 1 ? page : undefined }).filter((e) => e[1] !== undefined).map(([k, v]) => [k, String(v)]))
  return q.size ? `${base}?${q}` : base
}
