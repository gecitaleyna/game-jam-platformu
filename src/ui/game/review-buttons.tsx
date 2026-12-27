'use client'

import { useRef } from 'react'
import { ConfirmButton, Submit } from '../form'

/** İki düğme aynı formu gönderir; hangi işlem olduğu gizli alandadır. */
export function ReviewButtons() {
  const field = useRef<HTMLInputElement>(null)
  const send = (v: string) => { field.current!.value = v; field.current!.form!.requestSubmit() }
  return (
    <div className="row"><input ref={field} type="hidden" name="islem" defaultValue="taslak" />
      <Submit className="btn ghost" onClick={() => { field.current!.value = 'taslak' }}>Taslak olarak kaydet</Submit>
      <ConfirmButton title="Değerlendirmeyi onaylayalım mı?" text="Onayladıktan sonra puanların ve geri bildirimin değiştirilemez." confirm="Onayla ve kilitle" onConfirm={() => send('onayla')}>Onayla</ConfirmButton>
    </div>
  )
}
