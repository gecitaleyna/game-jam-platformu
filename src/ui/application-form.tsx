'use client'

import { useActionState, useEffect, useRef, useState } from 'react'
import { send } from './upload'
import { saveDraftAction, submitAction } from '@/modules/application/actions'
import { CATEGORY_LABEL } from '@/modules/application/schema'
import { ConfirmButton, Field, FormContext, FormMessage } from './form'
import { fileSize } from './format'

type Transcript = { id: string; originalName: string; size: number }
type DynamicField = { key: string; label: string; help: string | null; type: 'TEXT' | 'TEXTAREA' | 'URL' | 'SELECT'; required: boolean; options: string[] }
type Props = { eventId: string; autosave: boolean; fields: DynamicField[]; departments: { value: string; label: string; group: string }[]; transcript: Transcript | null; initial: Record<string, string> }

export function ApplicationForm({ eventId, autosave, fields, departments, transcript, initial }: Props) {
  const [state, submit, pending] = useActionState(submitAction, {})
  const form = useRef<HTMLFormElement>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const [saved, setSaved] = useState('')
  const [file, setFile] = useState(transcript)

  function scheduleSave() {
    if (!autosave) return
    clearTimeout(timer.current)
    setSaved('')
    timer.current = setTimeout(async () => {
      if (!form.current) return
      const result = await saveDraftAction({}, new FormData(form.current)).catch(() => ({ ok: false, message: 'Taslak kaydedilemedi. Bağlantını kontrol et.' }))
      setSaved(result.message ?? '')
    }, 1200)
  }
  useEffect(() => () => clearTimeout(timer.current), [])

  // Hata dönünce ilk hatalı alana git; klavye ve ekran okuyucu kullanan kişi hatayı aramaz.
  useEffect(() => {
    if (state.fields) form.current?.querySelector<HTMLElement>('[aria-invalid="true"], .err')?.closest('.field, fieldset')?.querySelector<HTMLElement>('input, select, textarea')?.focus()
  }, [state])

  const category = state.values?.category ?? initial.category
  return (
    <FormContext value={state}>
      <form ref={form} action={submit} onInput={scheduleSave} noValidate className="stack wide">
        <input type="hidden" name="eventId" value={eventId} />
        <input type="hidden" name="transcriptId" value={file?.id ?? ''} />
        <FormMessage state={state} />
        <section className="card stack"><h2>Sen kimsin?</h2>
          <div className="grid2">
            <Field name="fullName" label="Ad soyad" autoComplete="name" defaultValue={initial.fullName} />
            <Field name="studentNo" label="Öğrenci numarası" inputMode="numeric" defaultValue={initial.studentNo} />
            <Field name="phone" label="Cep telefonu" type="tel" autoComplete="tel" placeholder="05xx xxx xx xx" defaultValue={initial.phone} />
          </div>
        </section>
        <section className="card stack"><h2>Okulun</h2>
          <div className="grid2">
            <Field name="departmentId" label="Fakülte ve bölüm" options={departments} defaultValue={initial.departmentId} />
            <Field name="classYear" label="Sınıf" options={[1, 2, 3, 4, 5, 6].map((n) => ({ value: String(n), label: n > 4 ? `${n}. yıl` : `${n}. sınıf` }))} defaultValue={initial.classYear} />
            <Field name="gpa" label="Genel not ortalaması" inputMode="decimal" placeholder="3,12" help="4'lük sistemde" defaultValue={initial.gpa} />
          </div>
          <TranscriptPicker eventId={eventId} file={file} onUploaded={setFile} error={state.fields?.transcriptId} />
        </section>
        <section className="card stack"><h2>Jam'deki rolün</h2>
          <fieldset aria-describedby={state.fields?.category ? 'kategori-hata' : undefined}>
            <legend>Kategori</legend>
            <div className="choice" key={category}>{Object.entries(CATEGORY_LABEL).map(([v, l]) => <label key={v}><input type="radio" name="category" value={v} defaultChecked={category === v} />{l}</label>)}</div>
            {state.fields?.category && <div className="field" style={{ marginTop: 8 }}><span className="err" id="kategori-hata">{state.fields.category}</span></div>}
          </fieldset>
          {fields.map((f) => (
            <Field
              key={f.key} name={`alan_${f.key}`} label={f.label} help={f.help ?? undefined} optional={!f.required} defaultValue={initial[`alan_${f.key}`]}
              {...(f.type === 'SELECT' ? { options: f.options.map((o) => ({ value: o, label: o })) } : f.type === 'TEXTAREA' ? { rows: 4 } : { type: f.type === 'URL' ? 'url' : 'text', placeholder: f.type === 'URL' ? 'https://' : undefined })}
            />
          ))}
        </section>
        <div className="field">
          <label className="check" key={`a${state.values?.aydinlatma}`}><input type="checkbox" name="aydinlatma" value="1" defaultChecked={state.values?.aydinlatma === '1'} aria-invalid={state.fields?.aydinlatma ? true : undefined} aria-describedby={state.fields?.aydinlatma ? 'aydinlatma-hata' : undefined} /><span><a href="/kvkk" target="_blank">Aydınlatma metnini</a> okudum.</span></label>
          {state.fields?.aydinlatma && <span className="err" id="aydinlatma-hata">{state.fields.aydinlatma}</span>}
        </div>
        <div className="row">
          <ConfirmButton title="Başvurunu gönderelim mi?" text="Gönderince başvurun kilitlenir. Sonradan değişiklik için organizatör onayı gerekir." confirm="Gönder ve kilitle" disabled={pending} onConfirm={() => { clearTimeout(timer.current); form.current?.requestSubmit() }}>{pending ? 'Gönderiliyor…' : 'Gönder'}</ConfirmButton>
          <span className="soft" aria-live="polite">{saved || (autosave ? 'Yazdıkların taslak olarak kendiliğinden kaydedilir.' : '')}</span>
        </div>
      </form>
    </FormContext>
  )
}

function TranscriptPicker({ eventId, file, onUploaded, error }: { eventId: string; file: Transcript | null; onUploaded: (f: Transcript) => void; error?: string }) {
  const [progress, setProgress] = useState<number | null>(null)
  const [problem, setProblem] = useState('')

  async function upload(input: HTMLInputElement) {
    const chosen = input.files?.[0]
    input.value = ''
    if (!chosen) return
    setProblem('')
    if (chosen.size > 10 * 1024 * 1024) return setProblem('Dosya 10 MB sınırını aşıyor.')
    const data = new FormData()
    data.set('eventId', eventId)
    data.set('dosya', chosen)
    setProgress(0)
    const reply = await send('/api/transkript', data, setProgress)
    setProgress(null)
    if (reply.ok) onUploaded(reply.data as Transcript)
    else setProblem(reply.message!)
  }

  const message = problem || (file ? '' : error)
  return (
    <div className="field">
      <label htmlFor="transkript">Transkript</label>
      {file && <p className="notice ok">Yüklendi: <a href={`/api/dosya/${file.id}`}>{file.originalName}</a> ({fileSize(file.size)})</p>}
      <input id="transkript" type="file" accept="application/pdf,.pdf" disabled={progress !== null} aria-invalid={message ? true : undefined} aria-describedby="transkript-yardim" onInput={(e) => { e.stopPropagation(); void upload(e.currentTarget) }} style={{ paddingBlock: 11 }} />
      <small id="transkript-yardim">{file ? 'Yeni dosya seçersen öncekinin yerine geçer.' : 'PDF, en fazla 10 MB.'} Yalnızca sen ve etkinliğin organizatörleri görebilir.</small>
      <div aria-live="polite">{progress !== null && <progress value={progress} aria-label="Yükleniyor" />}{message && <span className="err">{message}</span>}</div>
    </div>
  )
}
