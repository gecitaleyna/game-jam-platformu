import 'dotenv/config'
import { pathToFileURL } from 'node:url'
import sharp from 'sharp'
import { grant, revoke, runCertificates } from '../src/modules/certificate/certificates'
import type { Actor } from '../src/modules/event/admin'
import { saveCategories, saveEntry } from '../src/modules/finance/budget'
import { DEFAULT_CATEGORIES, DEFAULT_TIERS } from '../src/modules/finance/defaults'
import { addSupport, saveSponsor, setSponsorLogo } from '../src/modules/finance/sponsors'
import { allocate, placeTeam, saveEquipment, saveMeal, saveWorkspaces } from '../src/modules/logistics/resources'
import { saveTask, setTaskStatus } from '../src/modules/logistics/tasks'
import { db } from '../src/server/db'

/**
 * Belge, sponsor, bütçe ve kaynak demosu. Var olan kayıtları silmez; yalnızca eksik etkinliğe ekler,
 * bu yüzden dolu bir veritabanında tek başına da çalıştırılabilir: npx tsx prisma/tohum-kaynak.ts
 * Sponsorlar ve logoları kurgudur.
 */
const HOUR = 3_600_000
const LOGOS: Record<string, [string, string]> = {
  'Filiz Yazılım': ['#2f7d4f', '<path d="M0 60V-6M0 10C-44 8-56-20-54-52-20-52 0-34 0 10ZM0-8C4-52 32-70 66-66 66-30 42-6 0-8Z" fill="#7cc562" stroke="#2f7d4f" stroke-width="9" stroke-linejoin="round" stroke-linecap="round"/>'],
  'Kök Kahve': ['#6b3f2a', '<path d="M-52-34h88v46a40 40 0 0 1-40 40h-8a40 40 0 0 1-40-40ZM36-20h14a22 22 0 0 1 0 44H34" fill="#f2b38a" stroke="#6b3f2a" stroke-width="9" stroke-linejoin="round"/><path d="M-26-56q-10-14 0-28M4-56q-10-14 0-28" fill="none" stroke="#6b3f2a" stroke-width="8" stroke-linecap="round"/>'],
  'Ayışığı Matbaa': ['#4b3fa0', '<path d="M26-58A62 62 0 1 0 52 32 50 50 0 0 1 26-58Z" fill="#ffd23f" stroke="#4b3fa0" stroke-width="9" stroke-linejoin="round"/>'],
  'Piksel Donanım': ['#1c4e80', '<g fill="#5b9bff" stroke="#1c4e80" stroke-width="8" stroke-linejoin="round"><path d="M-56-56h48v48h-48z"/><path d="M8-56h48v48H8z" fill="#ff7d6e"/><path d="M-56 8h48v48h-48z" fill="#ffd23f"/><path d="M8 8h48v48H8z"/></g>'],
}
export const logo = async (name: string) => {
  const [color, mark] = LOGOS[name]!
  const [a, b] = name.split(' ')
  return new Uint8Array(await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="640" height="260" viewBox="0 0 640 260"><g transform="translate(125 130) scale(1.25)">${mark}</g><g font-family="Segoe UI, Arial, sans-serif" fill="${color}"><text x="245" y="126" font-size="78" font-weight="800">${a}</text><text x="248" y="192" font-size="52" font-weight="500">${b}</text></g></svg>`)).trim().png().toBuffer())
}

async function actor(email: string): Promise<Actor & { id: string }> {
  const u = await db.user.findUniqueOrThrow({ where: { email }, include: { roles: true } })
  return { id: u.id, roles: u.roles }
}

async function sponsors(who: Actor, eventId: string, list: [name: string, tier: number, kind: 'CASH' | 'IN_KIND', description: string, amount: number | null, received: boolean][]) {
  const tiers = await db.sponsorTier.findMany({ where: { eventId }, orderBy: { position: 'asc' } })
  for (const [name, tier, kind, description, amount, received] of list) {
    const sponsorId = await saveSponsor(who, { eventId, sponsorId: '', name, tierId: tiers[tier]!.id, url: 'https://example.com', visible: true })
    await setSponsorLogo(who, sponsorId, `${name}.png`, await logo(name))
    await addSupport(who, { sponsorId, kind, description, amount, received })
  }
}
async function money(who: Actor, eventId: string, plan: Record<string, number>, entries: [category: string, description: string, amount: number, date: Date][]) {
  const rows = await db.budgetCategory.findMany({ where: { eventId }, orderBy: { position: 'asc' } })
  await saveCategories(who, { eventId, liste: rows.map((c) => ({ id: c.id, kind: c.kind, name: c.name, planned: (plan[c.name] ?? 0) * 100 })) })
  for (const [category, description, amount, date] of entries) await saveEntry(who, { eventId, entryId: '', categoryId: rows.find((c) => c.name === category)!.id, description, amount: amount * 100, date })
}
const SIGNERS = [{ name: 'Organizatör Demo', title: 'Etkinlik Organizatörü', position: 0 }, { name: 'Danışman Demo', title: 'Akademik Danışman', position: 1 }]

export async function seedResources() {
  const admin = await actor('yonetici@example.test')
  const org = await actor('organizator@example.test')
  const events = new Map((await db.event.findMany()).map((e) => [e.slug, e]))
  for (const e of events.values()) {
    if (!(await db.sponsorTier.count({ where: { eventId: e.id } }))) await db.sponsorTier.createMany({ data: DEFAULT_TIERS.map((name, position) => ({ eventId: e.id, name, position })) })
    if (!(await db.budgetCategory.count({ where: { eventId: e.id } }))) await db.budgetCategory.createMany({ data: DEFAULT_CATEGORIES.map((c, position) => ({ ...c, eventId: e.id, position })) })
    if (!(await db.certificateSigner.count({ where: { eventId: e.id } }))) await db.certificateSigner.createMany({ data: SIGNERS.map((s) => ({ ...s, eventId: e.id })) })
  }

  const jam = events.get('gece-jami-2026')!
  if (!(await db.sponsor.count({ where: { eventId: jam.id } }))) {
    const at = (base: Date, h: number) => new Date(+base + h * HOUR)
    await sponsors(admin, jam.id, [['Filiz Yazılım', 0, 'CASH', 'Ana sponsorluk bedeli', 2_500_000, true], ['Piksel Donanım', 1, 'IN_KIND', '6 çizim tableti, etkinlik boyunca', 1_800_000, true], ['Kök Kahve', 2, 'IN_KIND', 'Gece boyu kahve ve çay', 350_000, true], ['Ayışığı Matbaa', 2, 'CASH', 'Afiş ve yaka kartı desteği', 400_000, false]])
    await money(admin, jam.id, { 'Üniversite desteği': 15_000, 'Baskı ve tanıtım': 4_000, 'Ekipman ve kiralama': 6_000, 'Ödüller': 12_000 }, [['Üniversite desteği', 'Sağlık, kültür ve spor daire başkanlığı', 15_000, at(jam.campStarts, -200)], ['Baskı ve tanıtım', 'Afiş, yaka kartı ve sticker', 4_650, at(jam.campStarts, -48)], ['Ekipman ve kiralama', 'Uzatma kablosu ve çoklayıcı', 3_280, at(jam.campStarts, -24)]])
    await saveWorkspaces(admin, { eventId: jam.id, liste: [{ name: 'Bilgisayar Laboratuvarı 2', capacity: 8, note: 'Her masada priz var, projeksiyon açık.' }, { name: 'Atölye 101', capacity: 6, note: 'Sessiz çalışma alanı.' }] })
    await saveEquipment(admin, { eventId: jam.id, liste: [{ name: 'Çizim tableti', detail: 'Kalemiyle birlikte', quantity: 6 }, { name: 'Dizüstü bilgisayar', detail: '16 GB bellek', quantity: 4 }, { name: 'Oyun kolu', detail: 'USB', quantity: 8 }, { name: 'Çoklu priz', detail: '5 metre', quantity: 10 }] })
    const [rooms, gear, teams] = [await db.workspace.findMany({ where: { eventId: jam.id }, orderBy: { name: 'desc' } }), await db.equipment.findMany({ where: { eventId: jam.id } }), await db.team.findMany({ where: { eventId: jam.id }, orderBy: { number: 'asc' } })]
    const item = (name: string) => gear.find((g) => g.name === name)!.id
    const lab = rooms.find((r) => r.name.startsWith('Bilgisayar'))!
    const studio = rooms.find((r) => r.name.startsWith('Atölye'))!
    for (const [i, t] of teams.entries()) await placeTeam(admin, { eventId: jam.id, teamId: t.id, workspaceId: (i < 2 ? lab : studio).id })
    for (const t of teams) await allocate(admin, { equipmentId: item('Çizim tableti'), target: `takim:${t.id}`, quantity: 1 })
    await allocate(admin, { equipmentId: item('Dizüstü bilgisayar'), target: `takim:${teams[0]!.id}`, quantity: 1 })
    for (const r of [lab, studio]) await allocate(admin, { equipmentId: item('Çoklu priz'), target: `alan:${r.id}`, quantity: 4 })
    for (const [name, menu, h, servings, unit, paid] of [['Açılış ikramı', 'Çay, kahve, simit, meyve', 1, 20, 4_500, 86_000], ['Gece çorbası', 'Mercimek çorbası, ekmek. Vejetaryen uygundur.', 14, 20, 9_000, null], ['Kapanış kahvaltısı', 'Peynir, zeytin, domates, yumurta. Glutensiz ekmek ayrılır.', 40, 20, 12_000, null]] as const)
      await saveMeal(admin, { eventId: jam.id, mealId: '', name, menu, location: 'Atölye önü', servesAt: at(jam.jamStarts, h), servings, unit, paid })
    const task = (title: string, detail: string, assigneeId: string, dueAt: Date) => saveTask(admin, { eventId: jam.id, taskId: '', title, detail, assigneeId, dueAt })
    await task('Jüri salonunu hazırla', 'Projeksiyon, ses ve sunum sırası.', org.id, at(jam.jamEnds, 3))
    await task('Ödül heykelciklerini teslim al', '', org.id, at(jam.jamEnds, -4))
    await task('Yaka kartlarını dağıt', '', '', at(jam.jamStarts, 1))
    await task('Kablo ve priz kontrolü', 'Her alanda en az dört çoklu priz.', org.id, at(jam.jamStarts, -2))
    const tasks = await db.eventTask.findMany({ where: { eventId: jam.id } })
    for (const [title, status] of [['Ödül heykelciklerini teslim al', 'DOING'], ['Kablo ve priz kontrolü', 'DONE'], ['Yaka kartlarını dağıt', 'DONE']] as const) await setTaskStatus(admin, { taskId: tasks.find((t) => t.title === title)!.id, status })
  }

  const camp = events.get('mini-jam-2026')!
  if (!(await db.sponsor.count({ where: { eventId: camp.id } }))) {
    await sponsors(admin, camp.id, [['Kök Kahve', 0, 'CASH', 'Kamp sponsorluğu', 1_200_000, true], ['Ayışığı Matbaa', 2, 'IN_KIND', 'Not defteri ve kalem', 180_000, true]])
    await money(admin, camp.id, { 'Üniversite desteği': 10_000, 'Baskı ve tanıtım': 1_500, 'Ödüller': 5_000 }, [['Üniversite desteği', 'Kamp ödeneği', 10_000, camp.campStarts], ['Baskı ve tanıtım', 'Yönlendirme levhaları', 1_240, camp.campStarts]])
    await saveMeal(admin, { eventId: camp.id, mealId: '', name: 'Kampın son gün öğle yemeği', menu: 'Tavuklu pilav ya da sebzeli makarna, ayran', location: 'Yemekhane', servesAt: new Date(+camp.campEnds - 4 * HOUR), servings: 18, unit: 11_000, paid: null })
  }

  // Geçmiş etkinliğin belgeleri kendi tarihinde verilmiş görünür. Arşiv kilidi yalnızca bu kurulum için açılıp kapanır.
  const old = events.get('game-jam-2-2025')!
  // Katılımcı demo hesabının da belgesi olsun: geçen yıl birinci olan takımdaydı.
  const guest = await db.user.findUniqueOrThrow({ where: { email: 'katilimci@example.test' } })
  if (!(await db.roleAssignment.count({ where: { userId: guest.id, eventId: old.id } }))) {
    const { game } = await db.gameResult.findFirstOrThrow({ where: { eventId: old.id, rank: 1 }, include: { game: true } })
    await db.roleAssignment.create({ data: { userId: guest.id, role: 'PARTICIPANT', eventId: old.id } })
    await db.teamMember.create({ data: { teamId: game.teamId, eventId: old.id, userId: guest.id, category: 'DESIGNER', joinedAt: old.jamStarts } })
    await db.gameCredit.create({ data: { gameId: game.id, userId: guest.id, name: guest.name, duty: 'Karakter çizimi' } })
  }
  if (!(await db.certificate.count({ where: { eventId: old.id, userId: guest.id } }))) {
    await db.event.update({ where: { id: old.id }, data: { status: 'PUBLISHED' } })
    try {
      if (!(await db.sponsor.count({ where: { eventId: old.id } }))) {
        await sponsors(admin, old.id, [['Piksel Donanım', 0, 'CASH', 'Ana sponsorluk bedeli', 1_800_000, true], ['Filiz Yazılım', 1, 'CASH', 'Ödül desteği', 900_000, true]])
        await money(admin, old.id, { 'Üniversite desteği': 8_000, 'Ödüller': 9_000, 'Baskı ve tanıtım': 3_000 }, [['Üniversite desteği', 'Etkinlik ödeneği', 8_000, old.campStarts], ['Ödüller', 'Kazanan takımların ödülleri', 9_000, old.resultsAt], ['Baskı ve tanıtım', 'Afiş ve sahne arkası', 3_420, old.campStarts], ['Ulaşım ve konaklama', 'Konuk jürinin yolu', 2_150, old.jamEnds]])
      }
      await runCertificates(old.id, new Date(+old.resultsAt + HOUR))
      const wrong = (await db.certificate.count({ where: { eventId: old.id, revokedAt: { not: null } } })) ? null : await db.certificate.findFirst({ where: { eventId: old.id, kind: 'PARTICIPANT', userId: { not: guest.id } }, orderBy: { personName: 'desc' } })
      if (wrong) {
        await revoke(admin, { certificateId: wrong.id, reason: 'Ad soyad yanlış yazılmıştı.' })
        await grant(admin, { eventId: old.id, userId: wrong.userId, kind: 'PARTICIPANT', awardId: '', reason: '' })
      }
    } finally {
      await db.event.update({ where: { id: old.id }, data: { status: 'ARCHIVED' } })
    }
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  await seedResources()
  await db.$disconnect()
}
