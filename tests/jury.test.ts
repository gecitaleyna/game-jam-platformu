import { describe, expect, it } from 'vitest'
import { createEvent } from '@/modules/event/admin'
import * as games from '@/modules/game/games'
import { DEFAULT_AWARDS, DEFAULT_JURY } from '@/modules/jury/defaults'
import * as results from '@/modules/jury/results'
import * as reviews from '@/modules/jury/reviews'
import { awardsSchema, juryCriteriaSchema, reviewSchema, votingSchema } from '@/modules/jury/schema'
import { rank, reviewScore, winnersOf, type Criterion } from '@/modules/jury/score'
import * as votes from '@/modules/jury/votes'
import { db } from '@/server/db'
import { jamming, makeUser, winners } from './helpers'

const from = (h: number) => new Date(Date.now() + h * 3_600_000)
const why = 'Deneme gerekçesi'
const FEEDBACK = 'Atmosfer çok güçlü, bölüm geçişleri kısaltılabilir.'

const C = (id: string, weight: number, min = 1, max = 10): Criterion => ({ id, label: id, min, max, weight, position: 0 })
const S = (a: number, b: number) => [{ criterionId: 'a', value: a }, { criterionId: 'b', value: b }]

describe('puan hesabı', () => {
  const criteria = [C('a', 70), C('b', 30, 0, 5)]
  it('farklı aralıklar 100 üzerinden ağırlıkla birleşir', () => {
    expect(reviewScore(S(10, 5), criteria)).toBe(100)
    expect(reviewScore(S(1, 0), criteria)).toBe(0)
    expect(reviewScore(S(1, 5), criteria)).toBe(30)
    expect(reviewScore(S(4, 0), criteria)).toBe(23.33)
  })
  it('nihai puan jürilerin ortalamasıdır', () => {
    expect(rank([{ gameId: 'x', votes: 0, reviews: [S(10, 5), S(1, 0)] }], criteria, 'SHARED')[0]).toMatchObject({ score: 50, rank: 1, judges: 2 })
  })
  it('eşitlik kuralları', () => {
    const even = [C('a', 60), C('b', 40)]
    // x: 60*1 = 60, y: a=1/3 (20) + b=40 = 60
    const tie = [{ gameId: 'y', votes: 9, reviews: [S(4, 10)] }, { gameId: 'x', votes: 2, reviews: [S(10, 1)] }, { gameId: 'z', votes: 0, reviews: [S(1, 1)] }]
    const order = (rule: 'CRITERIA' | 'VOTES' | 'SHARED') => rank(tie, even, rule).map((r) => `${r.gameId}${r.rank}`)
    expect(order('CRITERIA')).toEqual(['x1', 'y2', 'z3'])
    expect(order('VOTES')).toEqual(['y1', 'x2', 'z3'])
    expect(order('SHARED')).toEqual(['x1', 'y1', 'z3'])
    const rows = rank(tie, even, 'SHARED')
    const award = (o: object) => winnersOf({ id: '1', kind: 'RANK', place: null, criterionId: null, gameId: null, ...o } as never, rows)
    expect(award({ place: 1 })).toEqual(['x', 'y'])
    expect(award({ place: 2 })).toEqual([])
    expect(award({ kind: 'PUBLIC' })).toEqual(['y'])
    expect(award({ kind: 'CRITERION', criterionId: 'b' })).toEqual(['y'])
    expect(award({ kind: 'MANUAL', gameId: 'z' })).toEqual(['z'])
  })
  it('PDF 26: hatalı ağırlık ve aralık reddedilir', () => {
    const parse = (rows: object[]) => juryCriteriaSchema.safeParse({ eventId: crypto.randomUUID(), liste: JSON.stringify(rows) })
    expect(parse([{ label: 'A', min: 1, max: 10, weight: 60 }]).error?.issues[0]!.message).toBe('Ağırlıkların toplamı 100 olmalı.')
    expect(parse([{ label: 'A', min: 5, max: 5, weight: 100 }]).success).toBe(false)
    expect(parse([{ label: 'A', min: 1, max: 10, weight: 60 }, { label: 'B', min: 0, max: 5, weight: 40 }]).success).toBe(true)
  })
})

/** Jam'i biten, iki oyunu yayında ve iki jürili etkinlik. */
async function judged(o: { voting?: boolean } = {}) {
  const c = await jamming()
  const e = c.event.id
  await db.juryCriterion.createMany({ data: DEFAULT_JURY.map((k) => ({ ...k, eventId: e })) })
  await db.award.createMany({ data: DEFAULT_AWARDS.map((a) => ({ ...a, eventId: e })) })
  const add = async (team: { id: string }, title: string, by: string) => {
    const g = await db.game.create({ data: { teamId: team.id, eventId: e, slug: crypto.randomUUID(), title, description: 'd', genre: 'g', engine: 'm', instructions: 'i' } })
    const v = await db.gameVersion.create({ data: { gameId: g.id, number: 1, notes: 'n', downloadUrl: 'https://a.test', snapshot: {}, submittedById: by } })
    return db.game.update({ where: { id: g.id }, data: { finalVersionId: v.id, publishedAt: new Date() } })
  }
  const [x, y] = [await add(c.a, 'X', c.inA.id), await add(c.b, 'Y', c.inB.id)]
  await db.event.update({ where: { id: e }, data: { jamEnds: from(-1), ...(o.voting && { voteOpens: from(-0.5), voteCloses: from(1) }) } })
  const judge2 = await makeUser([{ role: 'JUDGE', eventId: e }])
  const criteria = await db.juryCriterion.findMany({ where: { eventId: e }, orderBy: { position: 'asc' } })
  const give = (judge: Parameters<typeof reviews.saveReview>[0], gameId: string, value: number, islem: 'taslak' | 'onayla' = 'onayla', extra: Record<string, string> = {}) =>
    reviews.saveReview(judge, reviewSchema.parse({ gameId, islem, feedback: FEEDBACK, ...Object.fromEntries(criteria.map((k) => [`puan_${k.id}`, String(value)])), ...extra }))
  return { ...c, x, y, judge2, criteria, give }
}
type World = Awaited<ReturnType<typeof judged>>
const all = async (c: World) => { await c.give(c.judge, c.x.id, 9); await c.give(c.judge2, c.x.id, 7); await c.give(c.judge, c.y.id, 5); await c.give(c.judge2, c.y.id, 5) }

describe('jüri değerlendirmesi', () => {
  it('taslak eksik olabilir; onay eksiksiz ister ve kilitler', async () => {
    const c = await judged()
    const one = c.criteria[0]!.id
    await reviews.saveReview(c.judge, reviewSchema.parse({ gameId: c.x.id, islem: 'taslak', [`puan_${one}`]: '7' }))
    await expect(reviews.saveReview(c.judge, reviewSchema.parse({ gameId: c.x.id, islem: 'onayla', [`puan_${one}`]: '7' }))).rejects.toMatchObject({ fields: { [`puan_${c.criteria[1]!.id}`]: 'Puan ver.', feedback: expect.any(String) } })
    await expect(c.give(c.judge, c.x.id, 11)).rejects.toMatchObject({ fields: { [`puan_${one}`]: '1 ile 10 arasında olmalı.' } })
    await c.give(c.judge, c.x.id, 8)
    await expect(c.give(c.judge, c.x.id, 2)).rejects.toThrow('artık değiştirilemez')
    const row = await db.juryReview.findFirstOrThrow({ where: { gameId: c.x.id, judgeId: c.judge.id } })
    await expect(db.juryScore.updateMany({ where: { reviewId: row.id }, data: { value: 1 } })).rejects.toThrow('değiştirilemez')
    await expect(db.juryReview.update({ where: { id: row.id }, data: { status: 'DRAFT', submittedAt: null } })).rejects.toThrow('değiştirilemez')
    await expect(db.juryReview.delete({ where: { id: row.id } })).rejects.toThrow()
  })
  it('PDF 26: jüri başka jürinin puanını göremez, değiştiremez', async () => {
    const c = await judged()
    await c.give(c.judge, c.x.id, 9)
    const seen = await reviews.listForJudge(c.judge2, c.event.id)
    expect(seen!.games.every((g) => g.review === null)).toBe(true)
    const one = await reviews.getForJudge(c.judge2, c.x.id)
    expect(one!.reviews).toEqual([])
    expect(JSON.stringify([seen, one])).not.toContain(FEEDBACK)
    await c.give(c.judge2, c.x.id, 3)
    expect(await db.juryReview.count({ where: { gameId: c.x.id } })).toBe(2)
  })
  it('başka etkinliğin jürisi, katılımcı ve organizatör puan veremez; süre dolmadan kimse veremez', async () => {
    const [c, d] = [await judged(), await judged()]
    for (const who of [d.judge, c.inA, c.organizer]) await expect(c.give(who, c.x.id, 5)).rejects.toThrow('bulunamadı')
    expect(await reviews.listForJudge(d.judge, c.event.id)).toBeNull()
    const open = await jamming()
    const g = await db.game.create({ data: { teamId: open.a.id, eventId: open.event.id, slug: crypto.randomUUID(), title: 'T', description: 'd', genre: 'g', engine: 'm', instructions: 'i' } })
    expect(await reviews.getForJudge(open.judge, g.id)).toBeNull()
  })
  it('eksik takibi ve hatırlatma', async () => {
    const c = await judged()
    await c.give(c.judge, c.x.id, 9)
    await c.give(c.judge2, c.x.id, 9, 'taslak')
    const board = await reviews.getJuryBoard(c.organizer, c.event.id)
    expect(board!.missing).toHaveLength(3)
    expect(await reviews.getJuryBoard(c.judge, c.event.id)).toBeNull()
    expect(await reviews.remindJudges(c.organizer, c.event.id)).toBe(2)
    await reviews.remindJudges(c.organizer, c.event.id)
    expect(await db.emailOutbox.count({ where: { eventId: c.event.id, dedupeKey: { startsWith: 'juri:' } } })).toBe(2)
  })
  it('değerlendirme başlayınca ölçütler donar; ödüle bağlı ölçüt silinemez', async () => {
    const c = await judged()
    const liste = c.criteria.map(({ id, label, min, max, weight }) => ({ id, label, help: '', min, max, weight }))
    await results.saveAwards(c.organizer, awardsSchema.parse({ eventId: c.event.id, liste: JSON.stringify([{ name: 'En özgün', kind: 'CRITERION', criterionId: liste[4]!.id }]) }))
    await expect(results.saveCriteria(c.organizer, { eventId: c.event.id, liste: [{ ...liste[0]!, weight: 100 }] })).rejects.toThrow('bağlı bir ödül')
    await c.give(c.judge, c.x.id, 9, 'taslak')
    await expect(results.saveCriteria(c.organizer, { eventId: c.event.id, liste })).rejects.toThrow('Değerlendirme başladığı')
  })
})

describe('sonuçlar', () => {
  it('kesinleşir, zamanı gelmeden kimseye açılmaz, açıklanınca geri alınamaz', async () => {
    const c = await judged()
    await all(c)
    expect(await winners([results.finalizeResults(c.organizer, { eventId: c.event.id, note: '' }), results.finalizeResults(c.organizer, { eventId: c.event.id, note: '' })])).toBe(1)
    expect(await results.getResults(c.event.id)).toBeNull()
    expect(await results.getTeamResult(c.x.id)).toBeNull()
    await results.runResultAnnouncements()
    expect(await db.event.findUniqueOrThrow({ where: { id: c.event.id }, select: { resultsAnnouncedAt: true } })).toEqual({ resultsAnnouncedAt: null })
    expect(await db.emailOutbox.count({ where: { eventId: c.event.id, dedupeKey: { startsWith: 'sonuc:' } } })).toBe(0)
    const late = await makeUser([{ role: 'JUDGE', eventId: c.event.id }])
    await expect(c.give(late, c.x.id, 1)).rejects.toThrow('kesinleşti')
    await db.roleAssignment.deleteMany({ where: { userId: late.id } })
    await results.reopenResults(c.organizer, c.event.id)
    expect(await db.gameResult.count({ where: { eventId: c.event.id } })).toBe(0)
    await results.finalizeResults(c.organizer, { eventId: c.event.id, note: '' })
    await db.event.update({ where: { id: c.event.id }, data: { resultsAt: from(-0.1) } })
    const open = await results.getResults(c.event.id)
    expect(open!.rows.map((r) => [r.game.title, Number(r.score), r.rank])).toEqual([['X', 77.78, 1], ['Y', 44.44, 2]])
    expect(open!.awards.map((a) => [a.name, a.winners.map((w) => w.game.title)])).toEqual([['Birinci', ['X']], ['İkinci', ['Y']]])
    const mine = await results.getTeamResult(c.x.id)
    expect(mine).toMatchObject({ awards: ['Birinci'], reviews: [{ feedback: FEEDBACK }, { feedback: FEEDBACK }] })
    expect(JSON.stringify(mine)).not.toContain(c.judge.id)
    await results.runResultAnnouncements()
    await results.runResultAnnouncements()
    expect(await db.emailOutbox.count({ where: { eventId: c.event.id, dedupeKey: { startsWith: 'sonuc:' } } })).toBe(8)
    await expect(results.reopenResults(c.organizer, c.event.id)).rejects.toThrow('geri alınamaz')
    await expect(db.gameResult.update({ where: { gameId: c.y.id }, data: { score: 100 } })).rejects.toThrow()
  })
  it('eksik değerlendirmeyle yalnızca gerekçeyle, hiç puansız oyunla asla kesinleşmez; taslak sayılmaz', async () => {
    const c = await judged()
    const go = (note = '') => results.finalizeResults(c.organizer, { eventId: c.event.id, note })
    await c.give(c.judge, c.x.id, 9)
    await c.give(c.judge, c.y.id, 9, 'taslak')
    await expect(go(why)).rejects.toThrow('Hiç değerlendirilmemiş oyun var: Y.')
    await c.give(c.judge, c.y.id, 5)
    await expect(go()).rejects.toThrow('2 değerlendirme eksik')
    await expect(results.finalizeResults(c.judge, { eventId: c.event.id, note: why })).rejects.toThrow('bulunamadı')
    await go(why)
    expect((await db.event.findUniqueOrThrow({ where: { id: c.event.id } })).resultsNote).toBe(why)
  })
})

describe('halkın favorisi', () => {
  it('PDF 26: aynı anda gelen oylar tek oy olur; oy taşınabilir', async () => {
    const c = await judged({ voting: true })
    const fan = await makeUser([], 'x')
    expect(await winners(Array.from({ length: 10 }, () => votes.castVote(fan, c.x.id, '10.0.0.1')))).toBe(10)
    expect(await db.vote.count({ where: { eventId: c.event.id } })).toBe(1)
    await votes.castVote(fan, c.y.id, '10.0.0.1')
    expect([...(await votes.countVotes(c.event.id))]).toEqual([[c.y.id, 1]])
  })
  it('kendi oyununa, jüri, organizatör ve pencere dışında oy verilemez', async () => {
    const c = await judged({ voting: true })
    await expect(votes.castVote(c.inA, c.x.id, 'a')).rejects.toThrow('Kendi takımının')
    for (const who of [c.judge, c.organizer]) await expect(votes.castVote(who, c.x.id, 'a')).rejects.toThrow('katılamaz')
    await expect(db.vote.create({ data: { eventId: c.event.id, voterId: c.inA.id, gameId: c.x.id, ipHash: 'x' } })).rejects.toThrow('oy verilemez')
    await votes.castVote(c.inA, c.y.id, 'a')
    await games.setPublished(c.organizer, c.x.id, false)
    await expect(votes.castVote(c.inB, c.x.id, 'a')).rejects.toThrow('bulunamadı')
    await db.event.update({ where: { id: c.event.id }, data: { voteCloses: from(-0.1) } })
    await expect(votes.castVote(c.inB, c.y.id, 'a')).rejects.toThrow('kapalı')
  })
  it('aynı ağdan yığılma görünür; geçersiz sayılan oy sayılmaz ve yeniden verilemez', async () => {
    const c = await judged({ voting: true })
    const crowd = await Promise.all(Array.from({ length: 6 }, () => makeUser([], 'x')))
    for (const u of crowd) await votes.castVote(u, c.x.id, '10.0.0.9')
    const report = await votes.getVoteReport(c.organizer, c.event.id)
    expect(report!.clusters).toMatchObject([{ gameId: c.x.id, count: 6, fresh: 6 }])
    expect(await votes.getVoteReport(c.judge, c.event.id)).toBeNull()
    expect(report!.clusters[0]!.ipHash).not.toContain('10.0.0')
    expect(await votes.voidVotes(c.organizer, { gameId: c.x.id, ipHash: report!.clusters[0]!.ipHash, reason: why })).toBe(6)
    expect((await votes.countVotes(c.event.id)).size).toBe(0)
    await expect(votes.castVote(crowd[0]!, c.y.id, '10.0.0.9')).rejects.toThrow('geçersiz sayıldı')
  })
  it('oylama bitmeden sonuç kesinleşmez; tarih ayarları birbiriyle çelişemez', async () => {
    const c = await judged({ voting: true })
    await all(c)
    await expect(results.finalizeResults(c.organizer, { eventId: c.event.id, note: '' })).rejects.toThrow('oylaması bitmeden')
    await expect(results.saveVoting(c.organizer, { eventId: c.event.id, tieRule: 'VOTES', voteOpens: from(1), voteCloses: from(500) })).rejects.toMatchObject({ fields: { voteCloses: expect.any(String) } })
    expect(votingSchema.safeParse({ eventId: c.event.id, tieRule: 'VOTES', voteOpens: '', voteCloses: '' }).success).toBe(false)
  })
})

it('kopyalanan etkinlik ölçüt ve ödülleri kendi satırlarına alır', async () => {
  const c = await judged({ voting: true })
  await results.saveAwards(c.organizer, awardsSchema.parse({ eventId: c.event.id, liste: JSON.stringify([{ name: 'En özgün', kind: 'CRITERION', criterionId: c.criteria[4]!.id }, { name: 'Özel', kind: 'MANUAL', gameId: c.x.id }]) }))
  const id = await createEvent(c.organizer, { name: 'Kopya', year: 2027, sourceId: c.event.id })
  const copy = await db.event.findUniqueOrThrow({ where: { id }, include: { juryCriteria: true, awards: { orderBy: { position: 'asc' } } } })
  expect(copy.voteOpens).toBeNull()
  expect(copy.juryCriteria).toHaveLength(5)
  expect(copy.juryCriteria.some((k) => k.id === copy.awards[0]!.criterionId)).toBe(true)
  expect(copy.awards[1]!.gameId).toBeNull()
})
