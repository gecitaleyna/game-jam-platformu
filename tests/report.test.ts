import { randomUUID } from 'node:crypto'
import { strFromU8, unzipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { getArchive, searchArchive } from '@/modules/event/archive'
import { getPublicEvent } from '@/modules/event/service'
import { partsToXlsx, partToCsv, partToPdf } from '@/modules/report/export'
import { applicationGroups, getPart, reportScope } from '@/modules/report/stats'
import { reportFilterSchema, type Cell, type Part } from '@/modules/report/schema'
import { db } from '@/server/db'
import { jamming, makeCamp, makeEvent, makeTraining, makeUser, studentNo } from './helpers'

const HOUR = 3_600_000
const ago = (h: number) => new Date(Date.now() - h * HOUR)
const filter = (o: Record<string, string> = {}) => reportFilterSchema.parse(o)
const table = (p: Omit<Part, 'id' | 'title'>, id: string) => p.tables.find((t) => t.id === id)!
const row = (p: Omit<Part, 'id' | 'title'>, id: string, name: string) => table(p, id).rows.find((r) => r[0] === name)
const tile = (p: Omit<Part, 'id' | 'title'>, label: string) => p.tiles.find((t) => t.label === label)!.value

/** İki takımlı, sonuçları açıklanmış etkinlik: A oynanabilir oyunla birinci, B'nin oyunu yayımlanmamış. */
async function finished() {
  const j = await jamming()
  const eventId = j.event.id
  const word = randomUUID().slice(0, 8)
  const make = async (team: { id: string }, title: string, publishedAt: Date | null, rank: number, score: number) => {
    const game = await db.game.create({ data: { eventId, teamId: team.id, slug: randomUUID(), title, description: 'd', genre: 'Bulmaca', engine: 'Godot', technologies: [], instructions: '-', publishedAt } })
    const version = await db.gameVersion.create({ data: { gameId: game.id, number: 1, notes: '-', downloadUrl: 'https://example.com/oyun', submittedById: j.inA.id, submittedAt: ago(1.8), snapshot: {} } })
    await db.game.update({ where: { id: game.id }, data: { finalVersionId: version.id } })
    await db.gameResult.create({ data: { gameId: game.id, eventId, rank, score, votes: 3, judges: 1 } })
    return game
  }
  const [a, b] = [await make(j.a, `İnci ${word}`, new Date(), 1, 80), await make(j.b, `Gizli ${word}`, null, 2, 60)]
  await db.juryReview.create({ data: { gameId: a.id, judgeId: j.judge.id, status: 'SUBMITTED', submittedAt: ago(2), feedback: '' } })
  await db.jamTheme.create({ data: { eventId, title: `Işık ${word}`, description: 'd', revealAt: ago(3) } })
  await db.event.update({ where: { id: eventId }, data: { jamEnds: ago(1.5), resultsAt: ago(1), resultsFinalizedAt: ago(1) } })
  return { ...j, eventId, word, a: j.a, gameA: a, gameB: b }
}
const view = async (id: string) => (await getPublicEvent((await db.event.findUniqueOrThrow({ where: { id } })).slug))!

describe('arşiv', () => {
  it('kalıcı sayfa ancak sonuç tarihinden sonra oluşur ve kişisel veri taşımaz', async () => {
    const f = await finished()
    await db.event.update({ where: { id: f.eventId }, data: { resultsAt: new Date(Date.now() + HOUR) } })
    expect(await getArchive(await view(f.eventId))).toBeNull()
    await db.event.update({ where: { id: f.eventId }, data: { resultsAt: ago(1) } })
    await db.user.update({ where: { id: f.inA.id }, data: { name: `Ad ${f.word}` } })
    const a = (await getArchive(await view(f.eventId)))!
    expect(a.numbers).toMatchObject({ participants: 4, teams: 2, games: 1, votes: 6 })
    expect(a.judges).toHaveLength(1)
    expect(a.theme?.title).toBe(`Işık ${f.word}`)
    // Yayımlanmayan oyunun adı takım listesinde de görünmez.
    expect(a.teams.map((t) => t.game?.title ?? null)).toEqual([`İnci ${f.word}`, null])
    const text = JSON.stringify({ ...a, results: null })
    for (const secret of [`Ad ${f.word}`, f.inA.email, f.inA.id, `Gizli ${f.word}`]) expect(text).not.toContain(secret)
  })
  it('arama Türkçe harfleri tanır; açıklanmamış tema ve yayımlanmamış oyun bulunamaz', async () => {
    const f = await finished()
    const ids = async (q: string, o = {}) => (await searchArchive({ q, yil: undefined, durum: undefined, ...o })).events.map((e) => e.id)
    expect(await ids(`inci ${f.word}`)).toEqual([f.eventId])
    expect(await ids(`IŞIK ${f.word}`)).toEqual([f.eventId])
    expect(await ids(`inci ${f.word}`, { yil: 2025 })).toEqual([])
    expect(await ids(`inci ${f.word}`, { durum: 'suren' })).toEqual([])
    expect(await ids(`Gizli ${f.word}`)).toEqual([])
    expect((await searchArchive({ q: `Gizli ${f.word}`, yil: undefined, durum: undefined })).games).toEqual([])
    await db.jamTheme.update({ where: { eventId: f.eventId }, data: { revealAt: new Date(Date.now() + HOUR) } })
    expect(await ids(`ışık ${f.word}`)).toEqual([])
    await db.event.update({ where: { id: f.eventId }, data: { listed: false } })
    expect(await ids(`inci ${f.word}`)).toEqual([])
  })
  it('arşivlenen sonuçları uygulama dışından gelen sorgu da değiştiremez', async () => {
    const f = await finished()
    const training = await makeTraining(f.eventId, f.teacher.id, { from: -600, to: -500 })
    const other = await makeEvent()
    await db.event.update({ where: { id: f.eventId }, data: { status: 'ARCHIVED' } })
    const blocked = [
      () => db.gameResult.update({ where: { gameId: f.gameA.id }, data: { score: 1 } }),
      () => db.game.update({ where: { id: f.gameA.id }, data: { title: 'x' } }),
      () => db.game.delete({ where: { id: f.gameB.id } }),
      () => db.team.update({ where: { id: f.a.id }, data: { name: 'x' } }),
      () => db.team.create({ data: { eventId: f.eventId, number: 9, name: 'Yeni' } }),
      () => db.juryReview.updateMany({ where: { gameId: f.gameA.id }, data: { feedback: 'x' } }),
      () => db.training.update({ where: { id: training.id }, data: { title: 'x' } }),
      () => db.trainingStaff.deleteMany({ where: { trainingId: training.id } }),
      () => db.jamTheme.delete({ where: { eventId: f.eventId } }),
      // Kayıt başka etkinliğe taşınarak da arşivden çıkarılamaz.
      () => db.training.update({ where: { id: training.id }, data: { eventId: other.id } }),
      () => db.application.create({ data: { eventId: f.eventId, userId: f.inA.id } }),
    ]
    for (const run of blocked) await expect(run()).rejects.toThrow(/Arşivlenen/)
    // Başka etkinlik etkilenmez.
    await db.team.create({ data: { eventId: other.id, number: 1, name: 'Serbest' } })
  })
})

describe('istatistik', () => {
  it('rapora yalnızca yönetilen etkinlikler girer', async () => {
    const [a, b] = [await makeCamp(1), await makeCamp(1)]
    expect((await reportScope(a.organizer, filter()))!.events.map((e) => e.id)).toEqual([a.event.id])
    // Başkasının etkinliği adres çubuğundan da seçilemez.
    expect((await reportScope(a.organizer, filter({ etkinlik: b.event.id })))!.events).toEqual([])
    for (const who of [a.teacher, a.people[0]!, await makeUser()]) expect(await reportScope(who, filter())).toBeNull()
    const admin = await makeUser([{ role: 'SYSTEM_ADMIN', eventId: null }])
    expect((await reportScope(admin, filter({ etkinlik: b.event.id })))!.events).toHaveLength(1)
  })
  it('kabul oranı kararı verilenlerden, tekrar başvuru önceki etkinliklerden hesaplanır', async () => {
    const [old, now] = [await makeEvent({ open: false }), await makeEvent()]
    await db.event.update({ where: { id: old.id }, data: { selectionPublishedAt: ago(48) } })
    const faculty = await db.faculty.create({ data: { name: randomUUID(), departments: { create: [{ name: 'Yazılım' }, { name: 'Resim' }] } }, include: { departments: { orderBy: { name: 'desc' } } } })
    const people = await Promise.all(Array.from({ length: 5 }, () => makeUser()))
    const apply = async (eventId: string, i: number, category: 'PROGRAMMER' | 'DESIGNER', outcome?: 'MAIN' | 'RESERVE' | 'REJECTED', status: 'SUBMITTED' | 'DRAFT' = 'SUBMITTED') => {
      const file = await db.storedFile.create({ data: { ownerId: people[i]!.id, eventId, kind: 'TRANSCRIPT', storageKey: `transkript/${randomUUID()}`, originalName: 't.pdf', mime: 'application/pdf', size: 1, sha256: '0'.repeat(64) } })
      const app = await db.application.create({ data: { eventId, userId: people[i]!.id, status, category, fullName: 'Deneme', studentNo: studentNo(), phone: '+905321112233', gpa: 3, transcriptId: file.id, classYear: 2, submittedAt: ago(1), departmentId: faculty.departments[category === 'DESIGNER' ? 1 : 0]!.id } })
      if (outcome) await db.selection.create({ data: { applicationId: app.id, eventId, category, outcome, score: 50, rank: i + 1 } })
    }
    await apply(old.id, 0, 'PROGRAMMER', 'REJECTED')
    await apply(old.id, 1, 'PROGRAMMER', 'MAIN')
    await apply(now.id, 0, 'PROGRAMMER', 'MAIN')
    await apply(now.id, 1, 'PROGRAMMER', 'REJECTED')
    await apply(now.id, 2, 'DESIGNER', 'RESERVE')
    await apply(now.id, 3, 'DESIGNER')
    await apply(now.id, 4, 'DESIGNER', undefined, 'DRAFT')

    const organizer = await makeUser([{ role: 'ORGANIZER', eventId: now.id }])
    const run = async (o: Record<string, string> = {}) => { const f = filter(o); return getPart(organizer, (await reportScope(organizer, f))!.events, 'basvuru', f) }
    const p = await run()
    expect(tile(p, 'Başvuru')).toBe(4) // taslak sayılmaz
    expect(tile(p, 'Kabul oranı')).toBe(33.3) // 1 asil / 3 karar
    expect(row(p, 'sonuc', 'Tasarımcı')).toEqual(['Tasarımcı', 0, 1, 0, 1, 2, 0])
    expect(table(p, 'tekrar').rows.map((r) => r[1])).toEqual([2, 1, 1])
    expect(row(p, 'tekrar', 'Daha önce kabul edilmemiş')).toEqual(['Daha önce kabul edilmemiş', 1, 1, 100])
    const days = table(p, 'gunler').rows
    expect(days.reduce((n, r) => n + Number(r[1]), 0)).toBe(4)
    for (const id of ['fakulte', 'bolum', 'sinif', 'tekrar']) expect(table(p, id).rows.reduce((n, r) => n + Number(r[1]), 0)).toBe(4)
    // Süzgeç bütün tablolara birlikte uygulanır.
    const d = await run({ alan: 'DESIGNER', fakulte: faculty.id })
    expect(tile(d, 'Başvuru')).toBe(2)
    expect(table(d, 'bolum').rows.map((r: Cell[]) => r[0])).toEqual(['Resim'])
    expect(tile(await run({ fakulte: randomUUID() }), 'Kabul oranı')).toBeNull()
    expect((await applicationGroups([old.id])).every((g) => g.history === 'ilk')).toBe(true)
  })
  it('devam, teslim, jüri ve yıl karşılaştırması kayıtlarla tutar', async () => {
    const f = await finished()
    const closed = await makeTraining(f.eventId, f.teacher.id, { from: -600, to: -480 })
    const optional = await makeTraining(f.eventId, f.teacher.id, { from: -400, to: -340, mandatory: false })
    await db.attendance.createMany({ data: [...(['PRESENT', 'LATE', 'EXCUSED', 'ABSENT'] as const).map((status, i) => ({ trainingId: closed.id, userId: f.people[i]!.id, status, method: 'MANUAL' as const })), { trainingId: optional.id, userId: f.people[0]!.id, status: 'ABSENT', method: 'MANUAL' }] })
    await db.training.updateMany({ where: { eventId: f.eventId }, data: { attendanceClosedAt: new Date() } })
    const scope = (await reportScope(f.organizer, filter()))!
    const camp = await getPart(f.organizer, scope.events, 'egitim', filter())
    // 100, 50 ve 0'ın ortalaması; mazeretli kişinin oranı yoktur, seçmeli eğitim sayılmaz.
    expect(tile(camp, 'Devam ortalaması')).toBe(50)
    expect(tile(camp, 'Devam koşulunu sağlayan')).toBe(1)
    expect(tile(camp, 'Verilen eğitim')).toBe(3)
    const jam = await getPart(f.organizer, scope.events, 'jam', filter())
    expect(table(jam, 'teslim').rows[0]!.slice(1)).toEqual([2, 0, 0, 0, 100])
    expect(tile(jam, 'Jüri ilerlemesi')).toBe(50)
    expect(table(jam, 'sonuclar').rows.map((r) => r.slice(1, 3))).toEqual([[80, 1], [60, 2]])
    const years = await getPart(f.organizer, scope.events, 'yillar', filter())
    expect(table(years, 'yillar').rows).toEqual([['2026', 0, null, 4, 50, 3, 2, 70, 0]])
  })
  it('Excel, CSV ve PDF ekrandaki satırları taşır; metin formüle dönüşmez', async () => {
    const part: Part = { id: 'butce', title: 'Bütçe', tiles: [{ label: 'Gider', value: 123_456, type: 'money' }], tables: [
      { id: 'a', title: 'Gider / 2026: [şube]', columns: [{ label: 'Ad', type: 'text' }, { label: 'Tutar', type: 'money' }, { label: 'Oran', type: 'percent' }], rows: [['=1+1 & <b>ışık\u0001', 123_456, 33.3], ['Boş', null, null]], total: ['Toplam', 123_456, 33.3] },
      { id: 'b', title: 'Gider / 2026: [şube]', columns: [{ label: 'Ad', type: 'text' }], rows: [['x']] },
    ] }
    const files = unzipSync(partsToXlsx([part], 'Deneme'))
    const sheet = strFromU8(files['xl/worksheets/sheet2.xml']!)
    expect(sheet).toContain('t="inlineStr"><is><t xml:space="preserve">=1+1 &amp; &lt;b&gt;ışık</t>')
    expect(sheet).not.toContain('<f>')
    expect(sheet).toContain('<v>1234.56</v>')
    const names = [...strFromU8(files['xl/workbook.xml']!).matchAll(/<sheet name="([^"]+)"/g)].map((m) => m[1]!)
    expect(new Set(names).size).toBe(3)
    expect(names.every((n) => n.length <= 31 && !/[[\]:*?/\\]/.test(n))).toBe(true)
    const csv = partToCsv(part, 'Deneme')
    expect(csv).toContain("'=1+1")
    expect(csv).toContain('Toplam;1234,56;33,3')
    expect(Buffer.from((await partToPdf(part, 'Deneme', 'Kişi')).slice(0, 5)).toString()).toBe('%PDF-')
  })
})
