import 'dotenv/config'
import { createHash, randomUUID } from 'node:crypto'
import { pathToFileURL } from 'node:url'
import type { AttendanceStatus, Category, Outcome } from '../src/generated/prisma/enums'
import { rank, winnersOf } from '../src/modules/jury/score'
import { db } from '../src/server/db'
import { storage } from '../src/server/storage'
import { picture, type Scene } from './oyunlar'

/**
 * Geçmiş iki etkinliğin tarihçesi: başvurular, eğitimler, devam, hakediş ve 2024'ün oyunları.
 * Var olan kaydı silmez; eksik etkinliğe ekler: npx tsx prisma/tohum-arsiv.ts
 * Arşiv kaydı değişmediği için etkinlik doldurulurken yayına alınır, bitince yeniden arşivlenir.
 */
const HOUR = 3_600_000
const DAY = 24 * HOUR
const sha256 = (d: Uint8Array) => createHash('sha256').update(d).digest('hex')
const PDF = new TextEncoder().encode('%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[]/Count 0>>endobj\n%%EOF')
type Event = Awaited<ReturnType<typeof db.event.findUniqueOrThrow>>
type Student = { id: string; name: string; n: number }

async function store(folder: string, data: Uint8Array) {
  const storageKey = `${folder}/${randomUUID()}`
  await storage.put(storageKey, data)
  return storageKey
}

/** n, asıl demo verisindeki öğrenci sırasıdır; aynı kişi her yıl aynı numara ve bölümle başvurur. */
async function applications(event: Event, plan: [Student, Outcome | null][], organizerId: string) {
  const departments = await db.department.findMany({ orderBy: { id: 'asc' } })
  const design = ['Görsel İletişim Tasarımı', 'Resim', 'Mimarlık']
  const place: Record<string, number> = {}
  for (const [u, outcome] of plan) {
    if (await db.application.count({ where: { eventId: event.id, userId: u.id } })) continue
    const category: Category = u.n % 3 === 2 ? 'DESIGNER' : 'PROGRAMMER'
    const pool = departments.filter((d) => (category === 'DESIGNER') === design.includes(d.name))
    // Başvurular son günlere yığılır.
    const submittedAt = new Date(+event.applicationOpens + (1 - ((u.n * 13) % 40) ** 2 / 1600) * (Math.min(+event.applicationCloses, Date.now()) - +event.applicationOpens - DAY) + 9 * HOUR)
    const transcript = await db.storedFile.create({ data: { ownerId: u.id, eventId: event.id, kind: 'TRANSCRIPT', storageKey: await store('transkript', PDF), originalName: 'transkript.pdf', mime: 'application/pdf', size: PDF.byteLength, sha256: sha256(PDF) } })
    const app = await db.application.create({ data: {
      eventId: event.id, userId: u.id, status: 'SUBMITTED', fullName: u.name, studentNo: String(202100000000 + u.n * 7919), phone: `+905${String(550000000 + u.n * 1237)}`, category, transcriptId: transcript.id,
      departmentId: pool[(u.n * 5) % pool.length]!.id, classYear: Math.max(1, [2, 3, 2, 3, 1, 4, 2, 3, 5][u.n % 9]! - (event.year < 2025 ? 1 : 0)), gpa: Math.round((2.1 + ((u.n * 37) % 190) / 100) * 100) / 100, submittedAt, createdAt: submittedAt,
    } })
    if (!outcome) continue
    place[category] = (place[category] ?? 0) + 1
    const base = { MAIN: 88, RESERVE: 66, REJECTED: 48 }[outcome]
    await db.selection.create({ data: { applicationId: app.id, eventId: event.id, category, outcome, score: base - (u.n % 9), rank: place[category]!, decidedById: organizerId } })
    if (outcome === 'MAIN') await db.invitation.create({ data: { applicationId: app.id, eventId: event.id, category, status: 'ACCEPTED', expiresAt: event.campStarts, respondedAt: new Date(+event.applicationCloses + 3 * DAY) } })
  }
}

async function camp(event: Event, titles: string[], people: { id: string }[], staff: { teacher: string; assistant: string; organizer: string }, hourly: number) {
  if (await db.training.count({ where: { eventId: event.id } })) return
  await db.roleAssignment.createMany({ data: [{ userId: staff.teacher, role: 'INSTRUCTOR', eventId: event.id }, { userId: staff.assistant, role: 'ASSISTANT', eventId: event.id }], skipDuplicates: true })
  const status = (i: number, t: number): AttendanceStatus => ((i * 7 + t * 5) % 11 === 0 ? 'ABSENT' : (i * 3 + t) % 13 === 5 ? 'EXCUSED' : (i + t * 4) % 8 === 3 ? 'LATE' : 'PRESENT')
  for (const [t, title] of titles.entries()) {
    const startsAt = new Date(+event.campStarts + t * DAY)
    const endsAt = new Date(+startsAt + 2.5 * HOUR)
    const training = await db.training.create({ data: { eventId: event.id, title, description: 'Uygulamalı eğitim.', location: 'Bilgisayar Lab 1', startsAt, endsAt, attendanceClosedAt: new Date(+endsAt + 24 * HOUR), staff: { create: [{ userId: staff.teacher, role: 'INSTRUCTOR' }, { userId: staff.assistant, role: 'ASSISTANT' }] } }, include: { staff: true } })
    await db.attendance.createMany({ data: people.map((p, i) => ({ trainingId: training.id, userId: p.id, status: status(i, t), method: status(i, t) === 'ABSENT' ? ('SYSTEM' as const) : ('QR' as const), createdAt: startsAt })) })
    for (const s of training.staff) {
      const hourlyKurus = s.role === 'INSTRUCTOR' ? hourly : hourly / 2
      await db.earning.create({ data: { staffId: s.id, actualMinutes: 150, status: 'PAID', approvedMinutes: 150, hourlyKurus, amountKurus: hourlyKurus * 2.5, approvedById: staff.organizer, approvedAt: new Date(+endsAt + DAY), paidAt: new Date(+endsAt + 5 * DAY) } })
    }
  }
}

const WORKS: { team: string; title: string; description: string; genre: string; engine: string; scene: Scene; votes: number; scores: number[][] }[] = [
  { team: 'Kum Fırtınası', title: 'Son Vaha', description: 'Çölde kalan tek vahayı fırtınadan koru. Her piksel bir damla su eder.', genre: 'Strateji', engine: 'Godot', scene: 'kum', votes: 19, scores: [[8, 9, 8, 8, 9], [9, 8, 8, 9, 8]] },
  { team: 'Sekiz Bit', title: 'Kaktüs Kardeşler', description: 'İki kaktüs, tek saksı. Dikenlerine dokunmadan çölün öbür ucuna geç.', genre: 'Platform', engine: 'Unity', scene: 'damla', votes: 27, scores: [[8, 7, 9, 7, 8], [8, 8, 8, 7, 7]] },
  { team: 'Serap', title: 'Yalancı Göl', description: 'Gördüğün göllerin yalnızca biri gerçek. Gölgelere bakarak hangisi olduğunu bul.', genre: 'Bulmaca', engine: 'GameMaker', scene: 'yanki', votes: 11, scores: [[7, 8, 7, 6, 8], [7, 7, 8, 7, 7]] },
  { team: 'Pusula', title: 'Gömülü Harita', description: 'Kumun altındaki harita parçalarını birleştirip kervanı eve götür.', genre: 'Macera', engine: 'Unity', scene: 'kok', votes: 8, scores: [[6, 7, 7, 6, 6], [7, 6, 6, 6, 7]] },
]

async function firstJam(event: Event, people: Student[], judges: string[]) {
  if (await db.team.count({ where: { eventId: event.id } })) return
  const at = (h: number) => new Date(+event.jamStarts + h * HOUR)
  await db.roleAssignment.createMany({ data: judges.map((userId) => ({ userId, role: 'JUDGE' as const, eventId: event.id })), skipDuplicates: true })
  await db.jamTheme.create({ data: { eventId: event.id, title: 'Tek piksel', description: 'Tek bir pikselin her şeyi değiştirdiği bir oyun yapın.', revealAt: event.jamStarts, announcedAt: event.jamStarts } })
  // Beş takım kuruldu, biri teslim edemedi.
  const [programmers, designers] = [people.filter((p) => p.n % 3 !== 2), people.filter((p) => p.n % 3 === 2)]
  const criteria = await db.juryCriterion.findMany({ where: { eventId: event.id }, orderBy: { position: 'asc' } })
  const entries = []
  for (const [t, name] of [...WORKS.map((w) => w.team), 'Vaha Bekçileri'].entries()) {
    const members = [...programmers.slice(t * 2, t * 2 + 2), ...designers.slice(t, t + 1)]
    const team = await db.team.create({ data: { eventId: event.id, number: t + 1, name, createdAt: at(-20), members: { create: members.map((m) => ({ userId: m.id, category: m.n % 3 === 2 ? ('DESIGNER' as const) : ('PROGRAMMER' as const) })) } } })
    const w = WORKS[t]
    if (!w) continue
    const cover = await picture(w.scene, 1)
    const file = await db.storedFile.create({ data: { ownerId: members[0]!.id, eventId: event.id, kind: 'GAME_COVER', storageKey: await store('gorsel', cover), originalName: 'gorsel.webp', mime: 'image/webp', size: cover.byteLength, sha256: sha256(cover) } })
    const slug = w.title.toLocaleLowerCase('tr').replace(/ı/g, 'i').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-')
    const page = { title: w.title, description: w.description, genre: w.genre, engine: w.engine, technologies: ['Aseprite'], instructions: 'Ok tuşlarıyla oynanır.' }
    const credits = members.map((m, i) => ({ userId: m.id, name: m.name, duty: ['Oynanış programlama', 'Bölüm tasarımı', 'Piksel çizimler'][i]! }))
    const game = await db.game.create({ data: { ...page, slug, teamId: team.id, eventId: event.id, coverId: file.id, credits: { create: credits } } })
    const version = await db.gameVersion.create({ data: { gameId: game.id, number: 1, notes: 'Yarışma sürümü.', downloadUrl: `https://example.com/${slug}`, submittedById: members[0]!.id, submittedAt: new Date(+event.jamEnds - (t + 1) * HOUR), snapshot: { ...page, videoUrl: null, repoUrl: null, credits } } })
    await db.game.update({ where: { id: game.id }, data: { finalVersionId: version.id, publishedAt: new Date(+event.jamEnds + 2 * HOUR) } })
    for (const [k, judgeId] of judges.entries()) {
      const review = await db.juryReview.create({ data: { gameId: game.id, judgeId, feedback: 'Fikri net, bitmiş bir oyun.', scores: { create: w.scores[k]!.map((value, i) => ({ criterionId: criteria[i]!.id, value })) } } })
      await db.juryReview.update({ where: { id: review.id }, data: { status: 'SUBMITTED', submittedAt: new Date(+event.jamEnds + 5 * HOUR) } })
    }
    entries.push({ gameId: game.id, votes: w.votes, reviews: w.scores.map((s) => s.map((value, i) => ({ criterionId: criteria[i]!.id, value }))) })
  }
  const rows = rank(entries, criteria, 'CRITERIA')
  await db.gameResult.createMany({ data: rows.map(({ gameId, score, rank: place, votes, judges: n }) => ({ gameId, eventId: event.id, score, rank: place, votes, judges: n })) })
  for (const a of await db.award.findMany({ where: { eventId: event.id } })) await db.awardWinner.createMany({ data: winnersOf(a, rows).map((gameId) => ({ awardId: a.id, gameId })) })
}

async function spending(event: Event, organizerId: string) {
  if (await db.budgetEntry.count({ where: { eventId: event.id } })) return
  for (const [position, [kind, name, planned, actual]] of ([['INCOME', 'Üniversite desteği', 12_000, 12_000], ['EXPENSE', 'Ödüller', 4_000, 4_000], ['EXPENSE', 'Baskı ve tanıtım', 1_500, 1_820]] as const).entries()) {
    const found = await db.budgetCategory.findFirst({ where: { eventId: event.id, name } })
    const category = found ? await db.budgetCategory.update({ where: { id: found.id }, data: { plannedKurus: planned * 100 } }) : await db.budgetCategory.create({ data: { eventId: event.id, kind, name, plannedKurus: planned * 100, position: 50 + position } })
    await db.budgetEntry.create({ data: { eventId: event.id, categoryId: category.id, description: name, amountKurus: actual * 100, occurredAt: event.campStarts, createdById: organizerId } })
  }
}

export async function seedArchive() {
  const user = async (email: string) => (await db.user.findUniqueOrThrow({ where: { email: `${email}@example.test` } })).id
  const [organizer, teacher, assistant, selin, baris] = await Promise.all(['organizator', 'egitmen', 'yardimci', 'selin.er', 'baris.tan'].map(user)) as [string, string, string, string, string]
  const staff = { organizer, teacher, assistant }
  const students = (await db.user.findMany({ where: { email: { startsWith: 'ogrenci', endsWith: '@example.test' } }, select: { id: true, name: true, email: true } })).map((u): Student => ({ id: u.id, name: u.name, n: Number(/\d+/.exec(u.email)![0]) - 1 })).sort((a, b) => a.n - b.n)
  const pick = (from: number, to: number, outcome: Outcome) => students.filter((s) => s.n >= from && s.n < to).map((s): [Student, Outcome] => [s, outcome])

  // Yalnızca bir iki kez başvurmuş kişiler; aynı 46 öğrenci her yıl başvurmuş gibi görünmesin.
  const FIRST = ['Baran', 'Ceren', 'Deniz', 'Ege', 'Feray', 'Gökçe', 'Hazal', 'Ilgaz', 'Kaan', 'Lara', 'Melis'], LAST = ['Acar', 'Bulut', 'Çınar', 'Doğan', 'Ersoy', 'Fidan', 'Işık']
  const others: Student[] = []
  for (let i = 0; i < 58; i++) others.push({ n: 46 + i, name: `${FIRST[i % 11]} ${LAST[(i * 3) % 7]}`, id: (await db.user.upsert({ where: { email: `aday${i + 1}@example.test` }, update: {}, create: { email: `aday${i + 1}@example.test`, name: `${FIRST[i % 11]} ${LAST[(i * 3) % 7]}`, status: 'ACTIVE' } })).id })
  const extra = (from: number, to: number, outcome: Outcome) => others.slice(from, to).map((s): [Student, Outcome] => [s, outcome])
  for (const [slug, from, to] of [['gece-jami-2026', 22, 31], ['mini-jam-2026', 28, 40]] as const) await applications(await db.event.findUniqueOrThrow({ where: { slug } }), extra(from, to, 'REJECTED'), organizer)

  const open = await db.event.findUniqueOrThrow({ where: { slug: 'game-jam-3-2026' } })
  if (open.applicationCloses > new Date()) await applications(open, others.slice(40).map((s) => [s, null]), organizer)

  const fill = async (slug: string, run: (event: Event) => Promise<void>) => {
    const event = await db.event.findUniqueOrThrow({ where: { slug } })
    await db.event.update({ where: { id: event.id }, data: { status: 'PUBLISHED' } })
    await db.roleAssignment.createMany({ data: [{ userId: organizer, role: 'ORGANIZER', eventId: event.id }], skipDuplicates: true })
    try { await run(event) } finally { await db.event.update({ where: { id: event.id }, data: { status: 'ARCHIVED' } }) }
  }
  await fill('game-jam-1-2024', async (event) => {
    const main = pick(24, 39, 'MAIN')
    await applications(event, [...main, ...extra(0, 4, 'RESERVE'), ...pick(6, 9, 'REJECTED'), ...extra(4, 13, 'REJECTED')], organizer)
    await db.roleAssignment.createMany({ data: main.map(([u]) => ({ userId: u.id, role: 'PARTICIPANT' as const, eventId: event.id })), skipDuplicates: true })
    await camp(event, ['Piksel sanatına giriş', 'Oyun döngüsü', 'Ses ve his'], main.map(([u]) => u), staff, 30_000)
    await firstJam(event, main.map(([u]) => u), [selin, baris])
    await spending(event, organizer)
    await db.event.update({ where: { id: event.id }, data: { selectionPublishedAt: new Date(+event.applicationCloses + 2 * DAY), teamsPublishedAt: new Date(+event.jamStarts - 18 * HOUR), resultsFinalizedAt: new Date(+event.resultsAt - 3 * HOUR), resultsAnnouncedAt: event.resultsAt } })
  })
  await fill('game-jam-2-2025', async (event) => {
    const members = await db.teamMember.findMany({ where: { eventId: event.id }, orderBy: { userId: 'asc' }, select: { userId: true } })
    await applications(event, [...pick(12, 24, 'MAIN'), ...pick(24, 26, 'RESERVE'), ...extra(13, 16, 'RESERVE'), ...pick(0, 1, 'REJECTED'), ...extra(10, 13, 'REJECTED'), ...extra(16, 26, 'REJECTED')], organizer)
    if (!(await db.jamTheme.count({ where: { eventId: event.id } }))) await db.jamTheme.create({ data: { eventId: event.id, title: 'Derinlik', description: 'Yüzeyin altında kalanı anlatan bir oyun yapın.', revealAt: event.jamStarts, announcedAt: event.jamStarts } })
    await camp(event, ['Godot ile ilk sahne', 'Işık ve gölge', 'Oynanış prototipi', 'Ses tasarımı'], members.map((m) => ({ id: m.userId })), staff, 45_000)
  })
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  await seedArchive()
  await db.$disconnect()
}
