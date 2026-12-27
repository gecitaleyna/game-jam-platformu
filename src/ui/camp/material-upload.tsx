'use client'

import { useRouter } from 'next/navigation'
import { useRef, useState } from 'react'
import { send } from '../upload'

export function MaterialUpload({ trainingId }: { trainingId: string }) {
  const [progress, setProgress] = useState<number | null>(null)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const form = useRef<HTMLFormElement>(null)
  const router = useRouter()

  async function upload() {
    const data = new FormData(form.current!)
    const file = data.get('dosya') as File
    if (!file.size) return setMessage({ ok: false, text: 'Bir dosya seç.' })
    if (file.size > 20 * 1024 * 1024) return setMessage({ ok: false, text: 'Dosya 20 MB sınırını aşıyor.' })
    setMessage(null)
    setProgress(0)
    const reply = await send('/api/materyal', data, setProgress)
    setProgress(null)
    setMessage({ ok: reply.ok, text: reply.ok ? 'Dosya eklendi.' : reply.message! })
    if (reply.ok) { form.current?.reset(); router.refresh() }
  }
  return (
    <form ref={form} className="stack" onSubmit={(e) => { e.preventDefault(); void upload() }}>
      <div aria-live="polite">{message && <p className={`notice ${message.ok ? 'ok' : 'bad'}`}>{message.text}</p>}{progress !== null && <progress value={progress} aria-label="Yükleniyor" />}</div>
      <input type="hidden" name="trainingId" value={trainingId} />
      <div className="stack">
        <div className="field"><label htmlFor="dosya">Dosya</label><input id="dosya" name="dosya" type="file" accept=".pdf,.pptx,.docx,.zip,.png,.jpg,.jpeg" aria-describedby="dosya-y" style={{ paddingBlock: 11 }} /><small id="dosya-y">PDF, PPTX, DOCX, ZIP, PNG veya JPG. En fazla 20 MB.</small></div>
        <div className="field"><label htmlFor="dosya-baslik">Başlık <i>(isteğe bağlı)</i></label><input id="dosya-baslik" name="title" maxLength={120} /></div>
      </div>
      <div><button className="btn leaf sm" disabled={progress !== null}>{progress === null ? 'Dosyayı yükle' : 'Yükleniyor…'}</button></div>
    </form>
  )
}
