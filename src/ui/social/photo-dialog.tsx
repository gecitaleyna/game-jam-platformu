'use client'

import { useRef, useState, type ReactNode } from 'react'

/** Büyük görseller pencere açılınca yüklenir. Esc kapatır, odak karta döner. */
export function PhotoDialog({ label, cover, children }: { label: string; cover: ReactNode; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" className="coverbtn" aria-label={`Büyüt: ${label}`} onClick={() => { setOpen(true); dialog.current?.showModal() }}>{cover}</button>
      <dialog ref={dialog} className="photo" aria-label={label} onClose={() => setOpen(false)} onClick={(e) => { if (e.target === e.currentTarget) e.currentTarget.close() }}>{open && <div className="stack">{children}<div><button type="button" className="btn ghost sm" onClick={() => dialog.current?.close()}>Kapat</button></div></div>}</dialog>
    </>
  )
}
