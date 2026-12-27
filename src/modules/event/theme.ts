import { z } from 'zod'

const color = z.string().regex(/^#[0-9a-f]{6}$/i, 'Renk #rrggbb biçiminde olmalı.')
export const SECTIONS = ['takvim', 'kosullar', 'kurallar', 'ekip', 'sss', 'sponsorlar', 'iletisim'] as const
export const HEROES = ['bahce', 'gece', 'sade', 'kapak'] as const
export const FONTS = ['unbounded', 'figtree', 'baloo', 'grotesk'] as const
export type Section = (typeof SECTIONS)[number]

/** Etkinlik görünümü. Serbest CSS kabul edilmez; yalnızca doğrulanmış değerler sayfaya ulaşır. */
export const themeSchema = z.object({
  accent: color.default('#ff4a3d'),
  accentDark: color.default('#ff7d6e'),
  hero: z.enum(HEROES).default('bahce'),
  font: z.enum(FONTS).default('unbounded'),
  sections: z.array(z.enum(SECTIONS)).transform((v) => [...new Set(v)]).default(['takvim', 'kosullar', 'kurallar', 'sss', 'sponsorlar', 'iletisim']),
})
export type EventTheme = z.infer<typeof themeSchema>

/** Bozuk kayıt sayfayı düşürmez, varsayılan görünüme döner. */
export function parseTheme(value: unknown): EventTheme {
  const result = themeSchema.safeParse(value)
  return result.success ? result.data : themeSchema.parse({})
}

const FONT_VAR: Record<EventTheme['font'], string> = {
  unbounded: 'var(--font-display)', figtree: 'var(--font-body)', baloo: 'var(--font-baloo)', grotesk: 'var(--font-grotesk)',
}

/** Etkinliğin rengini ve yazı tipini, altındaki bütün bileşenlere CSS değişkeni olarak verir. */
export const themeVars = (t: EventTheme) =>
  ({
    '--ev-accent': t.accent, '--ev-ink': inkOn(t.accent), '--ev-accent-dark': t.accentDark, '--ev-ink-dark': inkOn(t.accentDark), '--ev-font': FONT_VAR[t.font],
    '--accent': 'var(--ev-now)', '--accent-ink': 'var(--ev-now-ink)',
  }) as Record<string, string>

/** WCAG göreli parlaklığa göre düğme yazısı için koyu veya açık renk seçer. */
export function inkOn(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }) as [number, number, number]
  const l = 0.2126 * r + 0.7152 * g + 0.0722 * b
  return (l + 0.05) / 0.05 > 1.05 / (l + 0.05) ? '#1b0710' : '#ffffff'
}
