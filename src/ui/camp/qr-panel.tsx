'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'

type Code = { open: boolean; count: number; size?: number; path?: string; secondsLeft?: number }

/** Kod her 30 saniyede değişir; ekran birkaç saniyede bir güncel olanı ister. */
export function QrPanel({ trainingId, total }: { trainingId: string; total: number }) {
  const [code, setCode] = useState<Code | null>(null)
  const [offline, setOffline] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const router = useRouter()
  const seen = useRef<number | null>(null)

  useEffect(() => {
    let stop = false
    let timer: ReturnType<typeof setTimeout>
    const load = async () => {
      try {
        const res = await fetch(`/api/yoklama-kodu/${trainingId}`, { cache: 'no-store' })
        if (!res.ok) throw new Error()
        const next = (await res.json()) as Code
        if (stop) return
        setCode(next)
        setOffline(false)
        // Kodu okutanlar yandaki listede de görünsün.
        if (!next.open || (seen.current !== null && seen.current !== next.count)) router.refresh()
        seen.current = next.count
        if (!next.open) return
      } catch {
        // Eski kodu göstermeye devam etmek öğrenciyi yanıltır.
        if (!stop) { setOffline(true); setCode(null) }
      }
      if (!stop) timer = setTimeout(load, 4000)
    }
    void load()
    return () => { stop = true; clearTimeout(timer) }
  }, [trainingId, router])

  return (
    <div className="stack">
      <div className="qr" ref={box}>
        {offline ? <p className="notice bad" role="alert">Koda ulaşılamıyor. Bağlantını kontrol et, yeniden deniyoruz.</p> : code?.open ? (
          <>
            <svg viewBox={`0 0 ${code.size} ${code.size}`} role="img" aria-label="Yoklama kodu" shapeRendering="crispEdges"><path d={code.path} fill="#000" /></svg>
            <b>Telefonunun kamerasıyla okut</b>
            <div className="row"><span className="tag ok num" aria-live="polite">{code.count} / {total} kişi burada</span><span className="tag num">{Math.ceil((code.secondsLeft ?? 0) / 60)} dk kaldı</span></div>
          </>
        ) : <p className="soft">{code ? 'Süre doldu.' : 'Kod hazırlanıyor…'}</p>}
      </div>
      <button type="button" className="btn leaf" onClick={() => void box.current?.requestFullscreen?.()}>Tam ekran göster</button>
    </div>
  )
}
