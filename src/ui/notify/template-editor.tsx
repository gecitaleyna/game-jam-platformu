'use client'

import { useState } from 'react'
import { resetTemplateAction, saveTemplateAction } from '@/modules/notify/actions'
import { fill, templateOf, varsOf, type TemplateKey } from '@/modules/notify/templates'
import { ActionForm, Field, Submit } from '../form'

/** Metni yazarken e-postanın nasıl görüneceği yanda güncellenir; alanların yerinde açıklamaları durur. */
export function TemplateEditor({ eventId, eventName, name, edited, subject, body, locked }: { eventId: string; eventName: string; name: TemplateKey; edited: boolean; subject: string; body: string; locked: boolean }) {
  const [text, setText] = useState({ subject, body })
  const vars = varsOf(name)
  const sample = { ...Object.fromEntries(Object.entries(vars).map(([k, label]) => [k, `[${label}]`])), etkinlik: eventName, ad: 'Ada Demir' }
  const form = (
    <ActionForm action={saveTemplateAction} onInput={(e) => { const t = e.target as HTMLInputElement; setText((v) => ({ ...v, [t.name]: t.value })) }}>
      <input type="hidden" name="eventId" value={eventId} /><input type="hidden" name="key" value={name} />
      <Field name="subject" label="Konu" maxLength={150} defaultValue={subject} />
      <Field name="body" label="Metin" rows={7} defaultValue={body} />
      <div className="small"><b>Kullanabileceğin alanlar</b><ul className="vars">{Object.entries(vars).map(([k, label]) => <li key={k}><code>{`{${k}}`}</code> {label}</li>)}</ul></div>
      <div><Submit>Metni kaydet</Submit></div>
    </ActionForm>
  )
  return (
    <div className="two mailedit">
      {locked ? <p className="soft">Arşivlenen etkinliğin metinleri değiştirilemez.</p> : <div className="stack">{form}{edited && <ActionForm action={resetTemplateAction}><input type="hidden" name="eventId" value={eventId} /><input type="hidden" name="key" value={name} /><div><Submit className="btn ghost sm">Varsayılan metne dön</Submit></div></ActionForm>}</div>}
      <div className="mail" aria-label="Ön izleme" role="group"><b>{fill(text.subject, sample)}</b><p className="body">Merhaba Ada Demir,{'\n\n'}{fill(text.body, sample)}{'\n\n'}{templateOf(name).link}: <span className="soft">(bağlantı kendiliğinden eklenir)</span></p></div>
    </div>
  )
}
