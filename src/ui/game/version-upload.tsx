'use client'

import { useRouter } from 'next/navigation'
import { useId, useRef, useState, type FormEvent } from 'react'
import { fileSize } from '../format'
import { send } from '../upload'

const MAX = 50 * 1024 * 1024

/** Büyük dosyada ilerlemeyi gösterebilmek için form, Server Action yerine API adresine gönderilir. */
export function VersionUpload({ teamId, first }: { teamId: string; first: boolean }) {
  const [state, setState] = useState<{ busy: boolean; percent: number; ok?: boolean; message?: string }>({ busy: false, percent: 0 })
  const [file, setFile] = useState<File | null>(null)
  const form = useRef<HTMLFormElement>(null)
  const id = useId()
  const router = useRouter()
  const fail = (message: string) => setState({ busy: false, percent: 0, ok: false, message })

  async function submit(e: FormEvent) {
    e.preventDefault()
    const data = new FormData(form.current!)
    if (!String(data.get('notes')).trim()) return fail('Bu sürümde ne değişti, kısaca yaz.')
    if (!file && !String(data.get('downloadUrl')).trim()) return fail('ZIP yükle ya da indirme bağlantısı yaz.')
    if (file && file.size > MAX) return fail('Oyun paketi 50 MB sınırını aşıyor.')
    if (file) data.set('dosya', file)
    setState({ busy: true, percent: 0 })
    const reply = await send('/api/oyun-surumu', data, (r) => setState({ busy: true, percent: Math.round(r * 100) }))
    if (!reply.ok) return fail(reply.message!)
    setState({ busy: false, percent: 0, ok: true, message: reply.message })
    setFile(null)
    form.current?.reset()
    router.refresh()
  }
  return (
    <form ref={form} onSubmit={submit} className="stack" noValidate>
      <input type="hidden" name="teamId" value={teamId} />
      <div aria-live="polite">{state.message && <p className={`notice ${state.ok ? 'ok' : 'bad'}`}>{state.message}</p>}</div>
      <div className="field"><label htmlFor={`${id}f`} className="btn ghost filebtn">{file ? 'Başka dosya seç' : 'ZIP dosyası seç'}<input id={`${id}f`} type="file" accept=".zip,application/zip" disabled={state.busy} onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></label>
        <small>{file ? `${file.name}, ${fileSize(file.size)}` : 'En fazla 50 MB. HTML5 oyunda index.html paketin içinde olmalı; o zaman tarayıcıda oynanır.'}</small></div>
      <div className="field"><label htmlFor={`${id}u`}>İndirme bağlantısı <i>(isteğe bağlı)</i></label><input id={`${id}u`} name="downloadUrl" type="url" placeholder="https://…" maxLength={500} /><small>Oyun 50 MB’tan büyükse ya da başka bir sitedeyse.</small></div>
      <div className="field"><label htmlFor={`${id}n`}>Bu sürümde ne değişti?</label><textarea id={`${id}n`} name="notes" rows={3} maxLength={1000} defaultValue={first ? 'İlk sürüm' : ''} /></div>
      {state.busy && <div className="meter" role="progressbar" aria-label="Yükleme" aria-valuenow={state.percent} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${state.percent}%` }} /></div>}
      <div><button className="btn" disabled={state.busy}>{state.busy ? (state.percent < 100 ? `Yükleniyor, %${state.percent}` : 'Paket denetleniyor…') : 'Sürümü teslim et'}</button></div>
    </form>
  )
}
