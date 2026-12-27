import type { Prisma } from '@/generated/prisma/client'
import { db } from '@/server/db'

type Dates = {
  status: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED'
  applicationOpens: Date
  applicationCloses: Date
  campStarts: Date
  jamStarts: Date
  jamEnds: Date
  resultsAt: Date
}

export type Phase = 'YAKINDA' | 'BASVURU' | 'DEGERLENDIRME' | 'KAMP' | 'JAM' | 'JURI' | 'SONUC'

export const PHASE_LABEL: Record<Phase, string> = {
  YAKINDA: 'Yakında',
  BASVURU: 'Başvurular açık',
  DEGERLENDIRME: 'Adaylar değerlendiriliyor',
  KAMP: 'Kamp sürüyor',
  JAM: 'Game Jam sürüyor',
  JURI: 'Jüri değerlendiriyor',
  SONUC: 'Tamamlandı',
}

/** Aşama ayrıca saklanmaz, tarihlerden hesaplanır; böylece tarihle çelişemez. */
export function phaseOf(e: Dates, now = new Date()): Phase {
  if (e.status === 'ARCHIVED' || now >= e.resultsAt) return 'SONUC'
  if (now >= e.jamEnds) return 'JURI'
  if (now >= e.jamStarts) return 'JAM'
  if (now >= e.campStarts) return 'KAMP'
  if (now >= e.applicationCloses) return 'DEGERLENDIRME'
  if (now >= e.applicationOpens) return 'BASVURU'
  return 'YAKINDA'
}

/** Sonuçlar açıklandıysa kamp başlayana kadar "değerlendiriliyor" demek yanıltıcı olur. */
export const phaseLabel = (e: Dates & { selectionPublishedAt: Date | null }) => {
  const phase = phaseOf(e)
  return phase === 'DEGERLENDIRME' && e.selectionPublishedAt ? 'Adaylar belli oldu' : PHASE_LABEL[phase]
}

export const isApplicationOpen = (e: Dates, now = new Date()) => e.status === 'PUBLISHED' && phaseOf(e, now) === 'BASVURU'

export const listPublicEvents = () =>
  db.event.findMany({
    where: { status: { in: ['PUBLISHED', 'ARCHIVED'] }, listed: true },
    orderBy: [{ year: 'desc' }, { applicationOpens: 'desc' }],
  })

const VIEW = {
  faqs: { orderBy: { position: 'asc' } },
  roles: { where: { role: { in: ['ORGANIZER', 'INSTRUCTOR', 'ASSISTANT'] } }, select: { role: true, user: { select: { name: true } } }, orderBy: { createdAt: 'asc' } },
  // Destek tutarları herkese açık sorguya hiç girmez.
  sponsorTiers: { where: { sponsors: { some: { visible: true } } }, orderBy: { position: 'asc' }, select: { id: true, name: true, sponsors: { where: { visible: true }, orderBy: { createdAt: 'asc' }, select: { id: true, name: true, url: true, logoId: true } } } },
} satisfies Prisma.EventInclude
export type EventView = Prisma.EventGetPayload<{ include: typeof VIEW }>

/** Taslak etkinlikler burada bulunamaz; adresi bilen de göremez. */
export const getPublicEvent = (slug: string) => db.event.findFirst({ where: { slug, status: { in: ['PUBLISHED', 'ARCHIVED'] } }, include: VIEW })

/** Yayın ön izlemesi; çağıran sayfa event:edit yetkisini denetler. */
export const getEventPreview = (id: string) => db.event.findUnique({ where: { id }, include: VIEW })

/** Ana sayfada öne çıkan etkinlik: önce başvurusu açık olan, yoksa en yakın tarihli yayın. */
export async function getFeaturedEvent() {
  const events = await db.event.findMany({ where: { status: 'PUBLISHED', listed: true }, orderBy: { applicationOpens: 'desc' } })
  return events.find((e) => isApplicationOpen(e)) ?? events[0] ?? null
}
