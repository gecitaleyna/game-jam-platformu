'use client'

import { useEffect, useRef, useState } from 'react'

/**
 * Oyun yalnızca istenince yüklenir. Çerçeve ayrı adresten gelir ve sandbox ana siteye erişimi kapatır;
 * allow-same-origin bilerek verilmez. Tam ekranı oyun değil, bizim düğmemiz açar.
 */
export function Player({ src, title, cover }: { src: string; title: string; cover: string | null }) {
  const [on, setOn] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const frame = useRef<HTMLIFrameElement>(null)
  useEffect(() => { if (on) frame.current?.focus() }, [on])
  return (
    <div className="stack tight">
      <div className="player" ref={box}>
        {on ? <iframe ref={frame} src={src} title={`${title} oyunu`} sandbox="allow-scripts allow-pointer-lock" referrerPolicy="no-referrer" allow="autoplay; gamepad" onLoad={() => frame.current?.focus()} /> : (
          <>{cover && <img src={cover} alt="" />}<button type="button" className="btn" onClick={() => setOn(true)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15l12-7.5z" /></svg>Tarayıcıda oyna</button></>
        )}
      </div>
      {on && <div className="row between"><span className="soft small">Tuşlar çalışmazsa oyunun üstüne tıkla.</span><div className="row"><button type="button" className="btn ghost sm" onClick={() => void box.current?.requestFullscreen()}>Tam ekran</button><button type="button" className="btn ghost sm" onClick={() => setOn(false)}>Oyunu kapat</button></div></div>}
    </div>
  )
}
