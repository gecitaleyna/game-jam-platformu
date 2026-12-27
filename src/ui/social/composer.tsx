'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { send } from '../upload'

const MAX_PHOTOS = 6
const MAX_VIDEO = 30 * 1024 * 1024
type Item = { file: File; url: string; video: boolean }
type Option = { id: string; name: string }

/** Telefon fotoğrafı gönderilmeden önce tarayıcıda küçülür: yükleme kısalır, sunucuya gereksiz veri gitmez. */
async function shrink(file: File) {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  const scale = Math.min(1, 2000 / Math.max(bitmap.width, bitmap.height))
  if (scale === 1 && file.size < 1_500_000 && /^image\/(jpeg|png|webp)$/.test(file.type)) return file
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.88))
  if (!blob) throw new Error('görsel')
  return new File([blob], file.name.replace(/\.\w+$/, '.jpg'), { type: 'image/jpeg' })
}

function TagPicker({ label, options, chosen, onChange }: { label: string; options: Option[]; chosen: string[]; onChange: (ids: string[]) => void }) {
  const [query, setQuery] = useState('')
  const id = useId()
  const q = query.trim().toLocaleLowerCase('tr')
  const found = q ? options.filter((o) => !chosen.includes(o.id) && o.name.toLocaleLowerCase('tr').includes(q)).slice(0, 6) : []
  return (
    <div className="field"><label htmlFor={id}>{label} <i>(isteğe bağlı)</i></label>
      <input id={id} value={query} autoComplete="off" placeholder="Adını yaz ve seç" onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (found[0]) { onChange([...chosen, found[0].id]); setQuery('') } } }} />
      <div aria-live="polite" className="row">{found.map((o) => <button type="button" className="btn ghost sm" key={o.id} onClick={() => { onChange([...chosen, o.id]); setQuery('') }}>{o.name} ekle</button>)}{q && !found.length && <small>Bu adla kimse bulunamadı.</small>}</div>
      {chosen.length > 0 && <div className="row">{chosen.map((c) => { const name = options.find((o) => o.id === c)?.name; return <button type="button" className="tag ok untag" key={c} aria-label={`${name} etiketini kaldır`} onClick={() => onChange(chosen.filter((x) => x !== c))}>{name} <span aria-hidden="true">×</span></button> })}</div>}
    </div>
  )
}

export function Composer({ eventId, albums, people, teams, approval }: { eventId: string; albums: { id: string; title: string }[]; people: Option[]; teams: Option[]; approval: boolean }) {
  const [items, setItems] = useState<Item[]>([])
  const [tagged, setTagged] = useState<string[]>([])
  const [teamTags, setTeamTags] = useState<string[]>([])
  const [open, setOpen] = useState(false)
  const [state, setState] = useState<{ busy?: string; ok?: boolean; message?: string }>({})
  const form = useRef<HTMLFormElement>(null)
  const last = useRef(items)
  last.current = items
  useEffect(() => () => last.current.forEach((i) => URL.revokeObjectURL(i.url)), [])
  const id = useId()
  const router = useRouter()

  async function add(list: FileList | null) {
    if (!list?.length) return
    setOpen(true)
    setState({ busy: 'Hazırlanıyor…' })
    const next = [...items]
    let problem = ''
    for (const file of list) {
      const video = file.type.startsWith('video/')
      if (next.length >= MAX_PHOTOS) { problem = `Bir paylaşımda en fazla ${MAX_PHOTOS} dosya olabilir.`; break }
      if (video && next.some((i) => i.video)) { problem = 'Bir paylaşımda tek video olabilir.'; continue }
      if (video && file.size > MAX_VIDEO) { problem = 'Video 30 MB sınırını aşıyor. Uzun videoyu YouTube veya Vimeo bağlantısıyla paylaş.'; continue }
      try {
        const ready = video ? file : await shrink(file)
        next.push({ file: ready, url: URL.createObjectURL(ready), video })
      } catch { problem = `${file.name} açılamadı. JPG, PNG veya WebP olarak kaydedip yeniden dene.` }
    }
    setItems(next)
    setState(problem ? { ok: false, message: problem } : {})
  }
  const drop = (item: Item) => { URL.revokeObjectURL(item.url); setItems((all) => all.filter((i) => i !== item)) }

  async function submit(e: FormEvent) {
    e.preventDefault()
    const data = new FormData(form.current!)
    if (!items.length && !String(data.get('videoUrl')).trim()) return setState({ ok: false, message: 'En az bir fotoğraf, bir video ya da video bağlantısı ekle.' })
    data.set('people', tagged.join())
    data.set('teams', teamTags.join())
    for (const i of items) data.append('dosya', i.file)
    setState({ busy: 'Yükleniyor…' })
    const { ok, message } = await send('/api/paylasim', data, (r) => setState({ busy: r < 1 ? `Yükleniyor, %${Math.round(r * 100)}` : 'Görseller hazırlanıyor…' }))
    if (!ok) return setState({ ok, message })
    items.forEach((i) => URL.revokeObjectURL(i.url))
    setItems([]); setTagged([]); setTeamTags([]); setOpen(false)
    form.current?.reset()
    setState({ ok, message })
    router.refresh()
  }
  const busy = !!state.busy
  return (
    <form ref={form} onSubmit={submit} className="card stack composer" noValidate>
      <input type="hidden" name="eventId" value={eventId} />
      <div aria-live="polite">{state.message && <p className={`notice ${state.ok ? 'ok' : 'bad'}`}>{state.message}</p>}</div>
      <div className="row between"><h2>Bir an paylaş</h2>
        <div className="row"><label className="btn filebtn">Fotoğraf veya video seç<input type="file" multiple accept="image/*,video/mp4,video/webm" disabled={busy} onChange={(e) => { void add(e.target.files); e.target.value = '' }} /></label>{!open && <button type="button" className="btn ghost" onClick={() => setOpen(true)}>Video bağlantısı ekle</button>}</div></div>
      {items.length > 0 && <ul className="previews">{items.map((i, n) => <li key={i.url}>{i.video ? <video src={i.url} muted playsInline preload="metadata" /> : <img src={i.url} alt={`Seçilen fotoğraf ${n + 1}`} />}<button type="button" className="icon" aria-label={`${n + 1}. dosyayı çıkar`} disabled={busy} onClick={() => drop(i)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg></button></li>)}</ul>}
      <div className="stack" hidden={!open}>
        <div className="field"><label htmlFor={`${id}c`}>Açıklama <i>(isteğe bağlı)</i></label><textarea id={`${id}c`} name="caption" rows={3} maxLength={1000} /></div>
        <div className="grid2">
          <div className="field"><label htmlFor={`${id}v`}>Kimler görsün?</label><select id={`${id}v`} name="visibility" defaultValue="EVENT"><option value="EVENT">Yalnızca etkinliktekiler</option><option value="PUBLIC">Herkes</option></select><small>{approval ? 'Herkese açık paylaşımı önce organizatör onaylar. ' : ''}İki durumda da salondaki paylaşım duvarında görünür.</small></div>
          <div className="field"><label htmlFor={`${id}a`}>Albüm <i>(isteğe bağlı)</i></label><select id={`${id}a`} name="albumId" defaultValue=""><option value="">Albümsüz</option>{albums.map((a) => <option key={a.id} value={a.id}>{a.title}</option>)}</select></div>
          <TagPicker label="Kişi etiketle" options={people} chosen={tagged} onChange={setTagged} />
          {teams.length > 0 && <TagPicker label="Takım etiketle" options={teams} chosen={teamTags} onChange={setTeamTags} />}
        </div>
        <div className="field"><label htmlFor={`${id}u`}>YouTube veya Vimeo bağlantısı <i>(isteğe bağlı)</i></label><input id={`${id}u`} name="videoUrl" type="url" placeholder="https://…" maxLength={300} /></div>
        <p className="soft small">Fotoğraftaki kişilerin iznini al. Konum bilgisi yüklerken silinir.</p>
        <div className="row"><button className="btn" disabled={busy}>{state.busy ?? 'Paylaş'}</button><button type="button" className="btn ghost" disabled={busy} onClick={() => { items.forEach((i) => URL.revokeObjectURL(i.url)); setItems([]); setOpen(false); setState({}); form.current?.reset() }}>Vazgeç</button></div>
      </div>
    </form>
  )
}
