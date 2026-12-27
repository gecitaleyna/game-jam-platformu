import { randomInt, randomUUID } from 'node:crypto'
import type { Role } from '@/generated/prisma/enums'
import { submitApplication, uploadTranscript } from '@/modules/application/service'
import { gameSchema } from '@/modules/game/schema'
import { db } from '@/server/db'

const DAY = 86_400_000
export const PDF = new TextEncoder().encode('%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\n%%EOF')
export const studentNo = () => String(randomInt(10 ** 11, 10 ** 12))

export async function makeEvent(o: { open?: boolean; correctionLimit?: number } = {}) {
  const base = Date.now() + (o.open === false ? -10 * DAY : 0)
  const at = (d: number) => new Date(base + d * DAY)
  return db.event.create({
    data: {
      slug: randomUUID(), name: 'Test etkinliği', year: 2026, summary: '-', description: '-', location: '-', contactEmail: 'a@test.edu.tr',
      status: 'PUBLISHED', programmerQuota: 16, designerQuota: 8, correctionLimit: o.correctionLimit ?? 1, theme: {},
      applicationOpens: at(-1), applicationCloses: at(5), campStarts: at(6), campEnds: at(8), jamStarts: at(9), jamEnds: at(11), resultsAt: at(12),
      fields: { create: [{ key: 'github', label: 'GitHub', type: 'URL', position: 1, options: [] }] },
    },
  })
}

export async function makeUser(roles: { role: Role; eventId: string | null }[] = [], passwordHash?: string) {
  const user = await db.user.create({
    data: { email: `${randomUUID()}@ogr.test.edu.tr`, name: 'Deneme Kişi', status: 'ACTIVE', passwordHash, roles: { create: roles } },
    include: { roles: true },
  })
  return user
}

let department: Promise<string> | undefined
const departmentId = () =>
  (department ??= db.faculty
    .create({ data: { name: randomUUID(), departments: { create: { name: 'Bilgisayar' } } }, include: { departments: true } })
    .then((f) => f.departments[0]!.id))

export async function validForm(user: Awaited<ReturnType<typeof makeUser>>, eventId: string, extra: Record<string, string> = {}) {
  const file = await uploadTranscript(user, eventId, 'transkript.pdf', PDF)
  return {
    fullName: 'Deneme Kişi', studentNo: studentNo(), phone: '0532 111 22 33', departmentId: await departmentId(),
    classYear: '2', gpa: '3,10', category: 'PROGRAMMER', transcriptId: file.id, alan_github: '', aydinlatma: '1', ...extra,
  }
}

/** Eşzamanlı çağrılardan kaçı başarılı oldu? */
export async function winners(calls: Promise<unknown>[]) {
  return (await Promise.allSettled(calls)).filter((r) => r.status === 'fulfilled').length
}

/** Başvuru süresi bitmiş, ölçütü tanımlı bir etkinlik ve gönderilmiş başvurular. */
export async function makeSelection(count: number, o: { programmerQuota?: number; reserveQuota?: number; autoInvite?: boolean; confirmHours?: number } = {}) {
  const event = await makeEvent()
  const criterion = await db.criterion.create({ data: { eventId: event.id, label: 'Genel', weight: 100, position: 0 } })
  const organizer = await makeUser([{ role: 'ORGANIZER', eventId: event.id }])
  const people = []
  for (let i = 0; i < count; i++) {
    const user = await makeUser([], 'x')
    const id = await submitApplication(user, event.id, await validForm(user, event.id, { classYear: '4' }))
    people.push({ user, id })
  }
  await db.event.update({ where: { id: event.id }, data: { applicationCloses: new Date(Date.now() - 1000), applicationOpens: new Date(Date.now() - DAY), programmerQuota: 1, reserveQuota: 10, ...o } })
  return { event, criterion, organizer, people }
}

/** Kampı süren bir etkinlik; organizatör, eğitmen ve katılımcılarıyla. */
export async function makeCamp(participants = 2, o: Record<string, number | boolean> = {}) {
  const { id } = await makeEvent()
  const at = (d: number) => new Date(Date.now() + d * DAY)
  const event = await db.event.update({
    where: { id },
    data: { applicationOpens: at(-30), applicationCloses: at(-20), campStarts: at(-5), campEnds: at(5), jamStarts: at(6), jamEnds: at(8), resultsAt: at(9), ...o },
  })
  const people = await Promise.all(Array.from({ length: participants }, () => makeUser([{ role: 'PARTICIPANT', eventId: id }], 'x')))
  return { event, people, organizer: await makeUser([{ role: 'ORGANIZER', eventId: id }]), teacher: await makeUser([{ role: 'INSTRUCTOR', eventId: id }]) }
}
/** Saatler şimdiye göredir; varsayılan eğitim 5 dakika önce başladı. */
export const makeTraining = (eventId: string, teacherId: string, o: { from?: number; to?: number; location?: string; mandatory?: boolean } = {}) =>
  db.training.create({
    data: {
      eventId, title: 'Unity temelleri', description: '-', location: o.location ?? randomUUID(), mandatory: o.mandatory ?? true,
      startsAt: new Date(Date.now() + (o.from ?? -5) * 60_000), endsAt: new Date(Date.now() + (o.to ?? 85) * 60_000),
      staff: { create: { userId: teacherId, role: 'INSTRUCTOR' } },
    },
    include: { staff: true },
  })

/** Jam'i süren, iki takımlı etkinlik. */
export async function jamming() {
  const c = await makeCamp(4)
  const from = (h: number) => new Date(Date.now() + h * 3_600_000)
  await db.event.update({ where: { id: c.event.id }, data: { campEnds: from(-3), jamStarts: from(-2), jamEnds: from(2), resultsAt: from(48), teamsPublishedAt: from(-3) } })
  const make = (number: number, members: typeof c.people) => db.team.create({ data: { eventId: c.event.id, number, name: `Takım ${number}`, members: { create: members.map((m) => ({ userId: m.id, category: 'PROGRAMMER' as const })) } } })
  const [a, b] = [await make(1, c.people.slice(0, 2)), await make(2, c.people.slice(2))]
  const judge = await makeUser([{ role: 'JUDGE', eventId: c.event.id }])
  const page = (team: { id: string }, members: { id: string }[], o: Record<string, string> = {}) => gameSchema.parse({ teamId: team.id, title: 'Kök', description: 'd', genre: 'Bulmaca', engine: 'Godot', technologies: 'GDScript, Blender', instructions: 'Oklar', ...Object.fromEntries(members.map((m) => [`gorev_${m.id}`, 'Kod'])), ...o })
  return { ...c, a, b, judge, page, inA: c.people[0]!, inA2: c.people[1]!, inB: c.people[2]! }
}
