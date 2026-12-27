'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { removeImageAction, updateThemeAction } from '@/modules/event/actions'
import { inkOn, SECTIONS, type EventTheme, type Section } from '@/modules/event/theme'
import { ActionForm, Field, KeepAfterReset, Submit } from './form'
import { send } from './upload'

const SECTION_LABEL: Record<Section, string> = { takvim: 'Takvim', kosullar: 'Koşullar ve kontenjan', kurallar: 'Kurallar', ekip: 'Ekip (organizatör ve eğitmen adları)', sss: 'Sık sorulan sorular', sponsorlar: 'Sponsorlar', iletisim: 'Yer ve iletişim' }
const HERO = [{ value: 'bahce', label: 'Bahçe' }, { value: 'gece', label: 'Gece bahçesi' }, { value: 'sade', label: 'Sade' }]
const FONT = [{ value: 'unbounded', label: 'Unbounded, geniş ve yuvarlak' }, { value: 'baloo', label: 'Baloo, yumuşak' }, { value: 'grotesk', label: 'Space Grotesk, teknik' }, { value: 'figtree', label: 'Figtree, sade' }]
const FONT_VAR = { unbounded: 'var(--font-display)', baloo: 'var(--font-baloo)', grotesk: 'var(--font-grotesk)', figtree: 'var(--font-body)' }

export function ThemeForm({ eventId, theme, name, hasCover, locked }: { eventId: string; theme: EventTheme; name: string; hasCover: boolean; locked: boolean }) {
  const [draft, setDraft] = useState(theme)
  const [order, setOrder] = useState<Section[]>([...theme.sections, ...SECTIONS.filter((s) => !theme.sections.includes(s))])
  const [shown, setShown] = useState(new Set(theme.sections))
  const move = (i: number, by: number) => setOrder((all) => { const copy = [...all]; const [s] = copy.splice(i, 1); copy.splice(i + by, 0, s!); return copy })
  const track = (e: React.FormEvent<HTMLFormElement>) => {
    const { name: key, value } = e.target as HTMLInputElement
    if (key in draft) setDraft((d) => ({ ...d, [key]: value }))
  }
  return (
    <ActionForm action={updateThemeAction} className="stack wide" onInput={track}>
      <input type="hidden" name="eventId" value={eventId} />
      <input type="hidden" name="sections" value={order.filter((s) => shown.has(s)).join(',')} />
      <section className="card stack"><h2>Renk ve yazı</h2>
        <div className="grid2">
          <Field name="accent" label="Vurgu rengi (açık tema)" type="color" defaultValue={theme.accent} />
          <Field name="accentDark" label="Vurgu rengi (koyu tema)" type="color" defaultValue={theme.accentDark} />
          <Field name="font" label="Başlık yazı tipi" options={FONT} defaultValue={theme.font} />
          <Field name="hero" label="Üst bölüm" options={hasCover ? [...HERO, { value: 'kapak', label: 'Kapak görseli' }] : HERO} defaultValue={theme.hero} help={hasCover ? undefined : 'Kapak görseli yüklersen burada seçebilirsin.'} />
        </div>
        <div className="swatch" aria-hidden="true">
          {([['#fbf6ee', '#34101f', draft.accent], ['#110e24', '#f7f0fc', draft.accentDark]] as const).map(([bg, ink, accent]) => (
            <div key={bg} style={{ background: bg, color: ink }}><strong style={{ fontFamily: FONT_VAR[draft.font], fontSize: 20, lineHeight: 1.2 }}>{name}</strong><span className="btn sm" style={{ background: accent, color: inkOn(accent) }}>Başvur</span></div>
          ))}
        </div>
        <p className="soft small">Düğme yazısı, seçtiğin renkte okunacak şekilde kendiliğinden koyu ya da açık olur.</p>
      </section>
      <section className="card stack tight"><h2>Sayfa düzeni</h2>
        <KeepAfterReset>{order.map((s, i) => (
          <div className="row between" key={s}>
            <label className="check"><input type="checkbox" checked={shown.has(s)} onChange={(e) => setShown((old) => { const next = new Set(old); if (e.target.checked) next.add(s); else next.delete(s); return next })} />{SECTION_LABEL[s]}</label>
            <div className="row">
              <button type="button" className="icon" disabled={i === 0} aria-label={`${SECTION_LABEL[s]}: yukarı taşı`} onClick={() => move(i, -1)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5m-6 6 6-6 6 6" /></svg></button>
              <button type="button" className="icon" disabled={i === order.length - 1} aria-label={`${SECTION_LABEL[s]}: aşağı taşı`} onClick={() => move(i, 1)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14m-6-6 6 6 6-6" /></svg></button>
            </div>
          </div>
        ))}</KeepAfterReset>
      </section>
      {!locked && <div><Submit>Görünümü kaydet</Submit></div>}
    </ActionForm>
  )
}

export function ImagePicker({ eventId, slot, label, current, locked }: { eventId: string; slot: 'logo' | 'cover'; label: string; current: string | null; locked: boolean }) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  async function upload(input: HTMLInputElement) {
    const file = input.files?.[0]
    if (!file) return
    setProblem('')
    if (file.size > 5 * 1024 * 1024) return setProblem('Görsel 5 MB sınırını aşıyor.')
    const body = new FormData()
    body.set('eventId', eventId)
    body.set('slot', slot)
    body.set('dosya', file)
    setBusy(true)
    const reply = await send('/api/etkinlik-gorseli', body)
    if (reply.ok) router.refresh()
    else setProblem(reply.message!)
    setBusy(false)
    input.value = ''
  }
  return (
    <div className="stack tight">
      {current && <img src={`/api/gorsel/${current}`} alt={`Şu anki ${label.toLocaleLowerCase('tr')}`} style={{ height: 120, maxWidth: '100%', objectFit: slot === 'logo' ? 'contain' : 'cover', borderRadius: 12, justifySelf: 'start' }} />}
      {!locked && (
        <>
          <div className="field"><label htmlFor={`gorsel-${slot}`}>{label}</label><input id={`gorsel-${slot}`} type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={(e) => void upload(e.currentTarget)} style={{ paddingBlock: 11 }} /><small>PNG, JPG veya WebP, en fazla 5 MB.</small>{problem && <span className="err" role="alert">{problem}</span>}</div>
          {current && <ActionForm action={removeImageAction}><input type="hidden" name="eventId" value={eventId} /><input type="hidden" name="slot" value={slot} /><div><Submit className="btn ghost sm">{label} kaldır</Submit></div></ActionForm>}
        </>
      )}
    </div>
  )
}
