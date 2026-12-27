'use client'

import { createContext, Fragment, useActionState, useContext, useEffect, useId, useRef, useState, type ComponentProps, type ReactNode } from 'react'
import { useFormStatus } from 'react-dom'
import type { FormState } from '@/server/action'

export type FormActionFn = (state: FormState, form: FormData) => Promise<FormState>
export const FormContext = createContext<FormState>({})

/** Server Action'a bağlı form: genel mesajı gösterir, alan hatalarını ve değerleri alanlara dağıtır. */
export function ActionForm({ action, children, hideOnSuccess, ...rest }: { action: FormActionFn; hideOnSuccess?: boolean; children: ReactNode } & Omit<ComponentProps<'form'>, 'action'>) {
  const [state, run] = useActionState(action, {})
  return (
    <FormContext value={state}>
      <form action={run} noValidate className="stack" {...rest}>
        <FormMessage state={state} />
        {!(hideOnSuccess && state.ok) && children}
      </form>
    </FormContext>
  )
}

export function FormMessage({ state }: { state: FormState }) {
  const box = useRef<HTMLDivElement>(null)
  // Uzun formda düğme altta, mesaj üstte kalır; görünmüyorsa mesaja kaydır.
  useEffect(() => {
    if (!state.message || !box.current) return
    const { top, bottom } = box.current.getBoundingClientRect()
    if (top < 0 || bottom > innerHeight) box.current.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
  }, [state])
  return <div aria-live="polite" ref={box}>{state.message && <p className={`notice ${state.ok ? 'ok' : 'bad'}`}>{state.message}</p>}</div>
}

type FieldProps = { name: string; label: string; help?: string; optional?: boolean; defaultValue?: string; options?: { value: string; label: string; group?: string }[]; rows?: number; emptyLabel?: string } & Omit<ComponentProps<'input'>, 'name' | 'defaultValue'>

export function Field({ name, label, help, optional, defaultValue = '', options, rows, emptyLabel = 'Seç', ...input }: FieldProps) {
  const id = useId()
  const { fields, values } = useContext(FormContext)
  const error = fields?.[name]
  const value = values?.[name] ?? defaultValue
  const common = {
    id, name, 'aria-invalid': error ? true : undefined,
    'aria-describedby': [help && `${id}-h`, error && `${id}-e`].filter(Boolean).join(' ') || undefined,
    'aria-required': !optional || undefined,
  }
  const groups = options && [...new Set(options.map((o) => o.group))]
  return (
    <div className="field">
      <label htmlFor={id}>{label} {optional && <i>(isteğe bağlı)</i>}</label>
      {options ? (
        <select key={value} {...common} defaultValue={value}>
          <option value="">{emptyLabel}</option>
          {groups!.map((g) => {
            const items = options.filter((o) => o.group === g).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)
            return g ? <optgroup key={g} label={g}>{items}</optgroup> : items
          })}
        </select>
      ) : rows ? (
        <textarea {...common} rows={rows} defaultValue={value} />
      ) : (
        <input {...common} {...input} defaultValue={value} />
      )}
      {help && <small id={`${id}-h`}>{help}</small>}
      {error && <span className="err" id={`${id}-e`}>{error}</span>}
    </div>
  )
}

/**
 * React, bir form eylemi bitince formu sıfırlar. Değeri state'te duran seçim kutusu ve onay kutusu
 * o anda ilk hâline döner ve ekran ile gönderilen değer ayrışır. Sıfırlamadan sonra yeniden çizeriz.
 */
export function KeepAfterReset({ children }: { children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  const [version, setVersion] = useState(0)
  useEffect(() => {
    const form = box.current?.closest('form')
    const redraw = () => setVersion((v) => v + 1)
    form?.addEventListener('reset', redraw)
    return () => form?.removeEventListener('reset', redraw)
  }, [])
  return <div ref={box} style={{ display: 'contents' }}><Fragment key={version}>{children}</Fragment></div>
}

/** Hata dönünce işaret korunur. */
export function Check({ name, label, defaultChecked }: { name: string; label: string; defaultChecked: boolean }) {
  const { values } = useContext(FormContext)
  const on = values ? values[name] === '1' : defaultChecked
  return <label className="check" key={String(on)}><input type="checkbox" name={name} value="1" defaultChecked={on} />{label}</label>
}

export function Submit({ children, className = 'btn', ...rest }: ComponentProps<'button'>) {
  const { pending } = useFormStatus()
  return <button className={className} disabled={pending} {...rest}>{pending ? 'Bekle…' : children}</button>
}

/** Geri alınamayan işlemler için onay penceresi. Esc ile kapanır, odak düğmeye döner. */
export function ConfirmButton({ title, text, confirm, children, className = 'btn', disabled, onConfirm }: { title: string; text: string; confirm: string; children: ReactNode; className?: string; disabled?: boolean; onConfirm?: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const { pending } = useFormStatus()
  return (
    <>
      <button type="button" className={className} disabled={disabled || pending} onClick={() => dialog.current?.showModal()}>{pending ? 'Bekle…' : children}</button>
      <dialog ref={dialog} aria-label={title}>
        <div className="stack">
          <h2>{title}</h2>
          <p>{text}</p>
          <div className="row">
            <button type="button" className={className.replace(' sm', '')} onClick={(e) => { dialog.current?.close(); if (onConfirm) onConfirm(); else e.currentTarget.form?.requestSubmit() }}>{confirm}</button>
            <button type="button" className="btn ghost" onClick={() => dialog.current?.close()}>Geri dön</button>
          </div>
        </div>
      </dialog>
    </>
  )
}
