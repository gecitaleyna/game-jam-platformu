import type { Event } from '@/generated/prisma/client'
import { db, type Tx } from '@/server/db'
import { dayTime } from '@/ui/format'
import { deadlineOf } from '../game/games'
import { runInputReminders } from '../jam/inputs'
import { remindLate } from '../jury/reviews'
import { notify } from './notify'

const HOUR = 3_600_000
const PERSON = { id: true, name: true, email: true } as const
const near = (at: Date, hours: number, now: Date) => at > now && +at - +now <= hours * HOUR

/**
 * Son tarihi yaklaşan işler için hatırlatmalar. Anahtarda son tarih de vardır: zamanlayıcı kaç kez
 * çalışırsa çalışsın bir kez gider, tarih değişirse yeni tarih için yeniden gider.
 */
async function remindEvent(tx: Tx, event: Event, now: Date) {
  const hours = event.reminderHours
  let sent = 0

  if (near(event.applicationCloses, hours, now)) {
    const drafts = await tx.application.findMany({ where: { eventId: event.id, status: 'DRAFT', user: { status: 'ACTIVE' } }, select: { user: { select: PERSON } } })
    sent += await notify(tx, { event, template: 'basvuru_hatirlat', people: drafts.map((d) => d.user), key: `hatirlat-basvuru:${event.id}:${+event.applicationCloses}`, path: `/panel/basvurum?etkinlik=${event.id}`, vars: { tarih: dayTime(event.applicationCloses) } })
  }

  // Yanıt süresi kısaysa davetin hemen ardından hatırlatma gitmesin diye sürenin yarısı beklenir.
  const invites = await tx.invitation.findMany({
    where: { eventId: event.id, status: 'PENDING', expiresAt: { gt: now, lte: new Date(+now + Math.min(hours, event.confirmHours / 2) * HOUR) } },
    select: { id: true, round: true, expiresAt: true, application: { select: { fullName: true, user: { select: PERSON } } } },
  })
  for (const i of invites) sent += await notify(tx, { event, template: 'davet_hatirlat', people: [{ ...i.application.user, name: i.application.fullName ?? i.application.user.name }], key: `hatirlat-davet:${i.id}:${i.round}`, path: `/panel/basvurum?etkinlik=${event.id}`, vars: { tarih: dayTime(i.expiresAt) } })

  const trainings = await tx.training.findMany({ where: { eventId: event.id, status: 'PLANNED', startsAt: { gt: now, lte: new Date(+now + hours * HOUR) } }, include: { staff: { select: { user: { select: PERSON } } } } })
  if (trainings.length) {
    const participants = await tx.user.findMany({ where: { status: 'ACTIVE', roles: { some: { eventId: event.id, role: 'PARTICIPANT' } } }, select: PERSON })
    for (const t of trainings) sent += await notify(tx, { event, template: 'egitim_hatirlat', people: [...participants, ...t.staff.map((s) => s.user)], key: `hatirlat-egitim:${t.id}:${+t.startsAt}`, path: `/panel/egitim/${event.id}/${t.id}`, vars: { egitim: t.title, tarih: dayTime(t.startsAt), yer: t.location } })
  }

  if (event.teamsPublishedAt && event.jamStarts <= now) {
    const teams = await tx.team.findMany({ where: { eventId: event.id, OR: [{ game: null }, { game: { finalVersionId: null } }] }, include: { members: { select: { user: { select: PERSON } } } } })
    for (const t of teams) {
      const due = deadlineOf(t, event)
      // Biri ayarlanan sürede, biri son üç saatte: yükleme için hâlâ vakit varken.
      const stage = near(due, Math.min(3, hours), now) ? 'son' : near(due, hours, now) ? 'ilk' : null
      if (stage) sent += await notify(tx, { event, template: 'teslim_hatirlat', people: t.members.map((m) => m.user), key: `hatirlat-teslim:${t.id}:${+due}:${stage}`, path: `/panel/jam/${event.id}/teslim`, vars: { takim: t.name, tarih: dayTime(due) } })
    }
  }

  if (event.jamEnds <= now && !event.resultsFinalizedAt && near(event.resultsAt, hours, now)) sent += await remindLate(tx, event)
  return sent
}

export async function runReminders(eventId?: string, now = new Date()) {
  const events = await db.event.findMany({ where: { id: eventId, status: 'PUBLISHED', reminderHours: { gt: 0 }, resultsAt: { gt: now } } })
  let sent = 0
  for (const e of events) sent += await db.$transaction((tx) => remindEvent(tx, e, now), { timeout: 20_000 })
  return { sent, inputs: eventId ? 0 : await runInputReminders() }
}
