'use client'

import { useRouter } from 'next/navigation'
import { useId, useState } from 'react'
import { send } from '../upload'

/** Dosya seçilince hemen yüklenir. */
export function ImageUpload({ target, id, label }: { target: 'logo' | 'devlog' | 'cover' | 'shot' | 'sponsor'; id: string; label: string }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const input = useId()
  const router = useRouter()

  async function upload(file: File | undefined) {
    if (!file) return
    if (file.size > 5 * 1024 * 1024) return setError('Görsel 5 MB sınırını aşıyor.')
    setBusy(true)
    setError('')
    const data = new FormData()
    data.set('hedef', target)
    data.set(target === 'sponsor' ? 'sponsorId' : 'id', id)
    data.set('dosya', file)
    const reply = await send(target === 'sponsor' ? '/api/sponsor-logo' : target === 'cover' || target === 'shot' ? '/api/oyun-gorseli' : '/api/takim-gorseli', data)
    if (reply.ok) router.refresh()
    else setError(reply.message!)
    setBusy(false)
  }
  return (
    <div className="field">
      <label htmlFor={input} className="btn ghost sm filebtn">{busy ? 'Yükleniyor…' : label}<input id={input} type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={(e) => { void upload(e.target.files?.[0]); e.target.value = '' }} /></label>
      <div aria-live="polite">{error && <span className="err">{error}</span>}</div>
    </div>
  )
}
