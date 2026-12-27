'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { flowerOf, KIND_LABEL } from './flower'
import type { FlowerInput } from './scene'

const CHAPTERS = [['acilis', 'Açılış'], ['basvuru', 'Başvuru'], ['kamp', 'Kamp'], ['takim', 'Takım'], ['jam', 'Jam'], ['final', 'Final'], ['arsiv', 'Arşiv']] as const
/** Yazısı kaydırmayla beliren bölümlerde, bağlantı doğrudan yazının göründüğü yere gider. */
const LANDING_POINT: Record<string, number> = { basvuru: 0.3, kamp: 0.42, arsiv: 0.6 }

/** Kişinin hareket seçimi, cihaz ayarından önce gelir. */
function savedMotion() {
  try {
    const v = localStorage.getItem('hareket')
    return v ? v === 'dur' : null
  } catch {
    return null
  }
}

type Props = { jars: [string, string, string, string]; nav: ReactNode; poster: ReactNode; children: ReactNode }

export function Journey({ jars, nav, poster, children }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const main = useRef<HTMLElement>(null)
  const scene = useRef<Awaited<ReturnType<typeof import('./scene').mountGarden>> | undefined>(undefined)
  const [ready, setReady] = useState(false)
  const [paused, setPaused] = useState(false)
  const [pollen, setPollen] = useState<[number, number]>([0, 14])
  const [chapter, setChapter] = useState(0)
  const [inside, setInside] = useState(false)

  useEffect(() => {
    const control = new AbortController()
    let flower = FIRST_FLOWER
    const onFlower = (e: Event) => {
      flower = (e as CustomEvent<FlowerInput>).detail
      scene.current?.setFlower(flower)
    }
    const still = savedMotion() ?? matchMedia('(prefers-reduced-motion:reduce)').matches
    setPaused(still)
    window.addEventListener('cicek', onFlower)
    // three.js yalnızca bu sayfada ve ilk boyamadan sonra indirilir.
    import('./scene')
      .then(async ({ mountGarden }) => {
        if (control.signal.aborted || !canvas.current || !main.current) return
        const first = flower
        scene.current = await mountGarden({
          canvas: canvas.current,
          secs: [...main.current.querySelectorAll<HTMLElement>(':scope > section')],
          jars,
          flower,
          paused: still,
          signal: control.signal,
          onPollen: (got, total) => setPollen([got, total]),
          onChapter: setChapter,
          onInside: setInside,
        })
        if (flower !== first) scene.current.setFlower(flower)
        setReady(true)
      })
      .catch((e: unknown) => control.signal.aborted || console.warn('3D sahne açılamadı, çizim gösteriliyor.', e))
    return () => {
      control.abort()
      scene.current = undefined
      window.removeEventListener('cicek', onFlower)
    }
    // Sahne bir kez kurulur; kavanoz adları sayfa ömrü boyunca değişmez.
  }, [])

  function togglePause() {
    scene.current?.setPaused(!paused)
    setPaused(!paused)
    try { localStorage.setItem('hareket', paused ? 'oynat' : 'dur') } catch { /* gizli sekmede kaydedilmez */ }
  }

  function jump(e: React.MouseEvent) {
    const id = (e.target as Element).closest('a')?.getAttribute('href')?.slice(1) ?? ''
    const section = document.getElementById(id)
    if (!(id in LANDING_POINT) || !section) return
    e.preventDefault()
    window.scrollTo(0, section.offsetTop + section.offsetHeight * LANDING_POINT[id]!)
  }

  return (
    <div className={`journey${inside ? ' inside' : ''}`} onClick={jump}>
      <div className="poster">{poster}</div>
      <canvas ref={canvas} aria-hidden="true" className={ready ? 'on' : ''} />
      <header>
        {nav}
        <span className="pollen num" aria-live="polite">{pollen[0] === pollen[1] ? 'Tüm polenler toplandı' : `Polen ${pollen[0]}/${pollen[1]}`}</span>
        {ready && <button type="button" className="still" onClick={togglePause} aria-label={paused ? 'Hareketi başlat' : 'Hareketi durdur'}><svg viewBox="0 0 24 24" aria-hidden="true"><path d={paused ? 'M8 5l11 7-11 7z' : 'M7 5h3.5v14H7zM13.5 5H17v14h-3.5z'} /></svg></button>}
      </header>
      <nav className="stem" aria-label="Bölümler">
        {CHAPTERS.map(([id, name], i) => (
          <a key={id} href={`#${id}`} aria-label={name} className={i <= chapter ? 'on' : ''}>
            <svg viewBox="-10 -10 20 20" aria-hidden="true">{[0, 72, 144, 216, 288].map((a) => <ellipse key={a} cy="-5.4" rx="3.7" ry="4.6" transform={`rotate(${a})`} />)}</svg>
            <span>{name}</span>
          </a>
        ))}
      </nav>
      <main ref={main} id="icerik">{children}</main>
    </div>
  )
}

const FIRST_FLOWER: FlowerInput = { colors: ['#ff4a3d', '#ffd23f'], concepts: ['Merak', 'Gece'] }

export function FlowerMaker() {
  const [flower, setFlower] = useState(FIRST_FLOWER)
  const update = (key: 'colors' | 'concepts', index: 0 | 1, value: string) => {
    const pair = [...flower[key]] as [string, string]
    pair[index] = value
    const next = { ...flower, [key]: pair }
    setFlower(next)
    window.dispatchEvent(new CustomEvent('cicek', { detail: next }))
  }
  const { kind, petals } = flowerOf(flower.concepts)
  return (
    <>
      <div className="pair">
        <label>Birinci renk<input type="color" value={flower.colors[0]} onChange={(e) => update('colors', 0, e.target.value)} /></label>
        <label>İkinci renk<input type="color" value={flower.colors[1]} onChange={(e) => update('colors', 1, e.target.value)} /></label>
        <label>Birinci kavram<input value={flower.concepts[0]} maxLength={18} onChange={(e) => update('concepts', 0, e.target.value)} /></label>
        <label>İkinci kavram<input value={flower.concepts[1]} maxLength={18} onChange={(e) => update('concepts', 1, e.target.value)} /></label>
      </div>
      <p aria-live="polite">{flower.concepts.map((c) => c || '…').join(' ve ')}: {petals} {KIND_LABEL[kind]} yapraklı bir çiçek.</p>
    </>
  )
}
