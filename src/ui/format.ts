const TZ = 'Europe/Istanbul'
export const day = (d: Date) => d.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', timeZone: TZ })
export const dayYear = (d: Date) => d.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: TZ })
export const dayTime = (d: Date) => d.toLocaleString('tr-TR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: TZ })
export const span = (a: Date, b: Date) => (day(a) === day(b) ? day(a) : `${day(a)} – ${day(b)}`)
export const decimal = (v: unknown) => (v == null ? '' : Number(v).toFixed(2).replace('.', ','))
/** Puan: gereksiz sıfırları göstermez (87,5 / 90). */
export const points = (v: unknown) => Number(v).toLocaleString('tr-TR', { maximumFractionDigits: 2 })
export const fileSize = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1).replace('.', ',')} MB`)
/** datetime-local alanı için Türkiye saati. */
export const localInput = (d: Date) => new Date(d.getTime() + 3 * 3_600_000).toISOString().slice(0, 16)
export const time = (d: Date) => d.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit', timeZone: TZ })
export const weekday = (d: Date) => d.toLocaleDateString('tr-TR', { weekday: 'long', timeZone: TZ })
export const lira = (kurus: number) => `${(kurus / 100).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} TL`
export const percent = (v: number) => `%${points(v)}`
export const duration = (min: number) => [Math.floor(min / 60) && `${Math.floor(min / 60)} sa`, (min % 60 || !min) && `${min % 60} dk`].filter(Boolean).join(' ')
