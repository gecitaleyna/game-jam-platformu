import { randomUUID } from 'node:crypto'
import { beforeAll, describe, expect, it } from 'vitest'
import { repoSummary } from '@/modules/application/github'
import { createEvent, updateGeneral } from '@/modules/event/admin'
import { drawTeams, type Person } from '@/modules/jam/draw'
import { DEFAULT_INPUTS } from '@/modules/jam/defaults'
import * as inputs from '@/modules/jam/inputs'
import * as jam from '@/modules/jam/jam'
import { githubRepo, myInputsSchema } from '@/modules/jam/schema'
import * as teams from '@/modules/jam/teams'
import * as work from '@/modules/jam/workspace'
import { revokeRole } from '@/modules/user/service'
import { db } from '@/server/db'
import { makeCamp, makeUser, winners } from './helpers'

const HOUR = 3_600_000
const from = (h: number) => new Date(Date.now() + h * HOUR)
const reload = (id: string) => db.user.findUniqueOrThrow({ where: { id }, include: { roles: true } })
const why = 'Deneme gerekçesi'

/** İlk `programmers` kişi programcı, kalanı tasarımcı olarak başvurmuş sayılır. */
async function camp(programmers: number, designers: number, o: Record<string, number | boolean> = {}) {
  const c = await makeCamp(programmers + designers, { teamCount: 2, teamProgrammers: 2, teamDesigners: 1, ...o })
  await db.application.createMany({ data: c.people.map((p, i) => ({ userId: p.id, eventId: c.event.id, category: i < programmers ? ('PROGRAMMER' as const) : ('DESIGNER' as const) })) })
  await db.inputType.createMany({ data: DEFAULT_INPUTS.map((t) => ({ ...t, eventId: c.event.id })) })
  return c
}
const draw = (c: Awaited<ReturnType<typeof camp>>, method: 'BALANCED' | 'RANDOM' = 'BALANCED') => teams.createDraw(c.organizer, { eventId: c.event.id, method, onlyEligible: false })
async function published(o: { jam?: boolean } = {}) {
  const c = await camp(4, 2)
  await draw(c)
  await teams.publishTeams(c.organizer, c.event.id)
  if (o.jam) await db.event.update({ where: { id: c.event.id }, data: { campEnds: from(-2), jamStarts: from(-1), jamEnds: from(24) } })
  const list = await db.team.findMany({ where: { eventId: c.event.id }, orderBy: { number: 'asc' }, include: { members: true } })
  const user = (id: string) => c.people.find((p) => p.id === id)!
  const [a, b] = [list[0]!, list[1]!]
  return { ...c, a, b, inA: user(a.members[0]!.userId), inA2: user(a.members[1]!.userId), inB: user(b.members[0]!.userId) }
}

describe('takım dağıtımı', () => {
  const crowd = (p: number, d: number): Person[] => Array.from({ length: p + d }, (_, i) => ({ userId: String(i), category: i < p ? 'PROGRAMMER' : 'DESIGNER', score: 40 + ((i * 37) % 60), classYear: 1 + (i % 4), departmentId: String(i % 3) }))
  const rules = { teamCount: 8, teamProgrammers: 2, teamDesigners: 1 }

  it.each(['BALANCED', 'RANDOM'] as const)('PDF örneği (%s): 16 programcı ve 8 tasarımcıdan 2+1 kişilik 8 takım çıkar', (method) => {
    const { teams, left } = drawTeams(crowd(16, 8), rules, method)
    expect(teams).toHaveLength(8)
    for (const t of teams) expect(t.map((p) => p.category)).toEqual(['PROGRAMMER', 'PROGRAMMER', 'DESIGNER'])
    expect(new Set(teams.flat().map((p) => p.userId)).size).toBe(24)
    expect(left).toHaveLength(0)
  })
  it('dengeli yöntem puan farkını rastgeleye göre belirgin düşürür', () => {
    const average = (m: 'BALANCED' | 'RANDOM') => Array.from({ length: 30 }, () => drawTeams(crowd(16, 8), rules, m).gap!).reduce((a, b) => a + b) / 30
    expect(average('BALANCED')).toBeLessThan(average('RANDOM') / 2)
  })
  it('tasarımcı yetmezse kaç takım kurulabileceğini söyleyip durur', () => {
    expect(() => drawTeams(crowd(16, 5), rules, 'BALANCED')).toThrow('8 tasarımcı gerekiyor, 5 kişi var. Bu dağılımla en fazla 5 takım kurulabilir.')
  })
  it('tasarımcısız dağılım ve fazla kişi de çalışır', () => {
    const { teams, left } = drawTeams(crowd(7, 1), { teamCount: 3, teamProgrammers: 2, teamDesigners: 0 }, 'BALANCED')
    expect([teams.flat().length, left.length]).toEqual([6, 2])
  })
})

describe('takım kurma', () => {
  it('yetersiz tasarımcıda hiçbir şey yazılmaz, eski ön izleme bozulmaz', async () => {
    const c = await camp(4, 2)
    await draw(c)
    const before = await db.teamMember.findMany({ where: { eventId: c.event.id }, orderBy: { userId: 'asc' } })
    await db.event.update({ where: { id: c.event.id }, data: { teamDesigners: 2 } })
    await expect(draw(c)).rejects.toThrow('4 tasarımcı gerekiyor, 2 kişi var')
    expect(await db.teamMember.findMany({ where: { eventId: c.event.id }, orderBy: { userId: 'asc' } })).toEqual(before)
    expect(await db.teamDraw.count({ where: { eventId: c.event.id } })).toBe(1)
  })
  it('her deneme geçmişte kalır, geçmiş değiştirilemez; aynı anda iki deneme çakışmaz', async () => {
    const c = await camp(4, 2)
    expect(await winners([draw(c), draw(c, 'RANDOM'), draw(c)])).toBe(3)
    const rows = await db.teamDraw.findMany({ where: { eventId: c.event.id }, orderBy: { number: 'asc' } })
    expect(rows.map((r) => r.number)).toEqual([1, 2, 3])
    expect(await db.team.count({ where: { eventId: c.event.id } })).toBe(2)
    await expect(db.teamDraw.update({ where: { id: rows[0]!.id }, data: { result: [] } })).rejects.toThrow()
  })
  it('ön izlemeyi yalnızca organizatör görür; açıklanınca yeniden oluşturulamaz', async () => {
    const c = await camp(4, 2)
    await draw(c)
    expect(await teams.listTeams(c.organizer, c.event.id)).toHaveLength(2)
    expect(await teams.listTeams(c.people[0]!, c.event.id)).toHaveLength(0)
    expect(await teams.listTeams(c.teacher, c.event.id)).toHaveLength(0)
    expect(await teams.myTeam(c.people[0]!.id, c.event.id)).toBeNull()
    const team = await db.team.findFirstOrThrow({ where: { eventId: c.event.id, members: { some: { userId: c.people[0]!.id } } } })
    await expect(work.getWorkspace(c.people[0]!, team.id)).rejects.toThrow('Takım bulunamadı')
    expect(await winners([teams.publishTeams(c.organizer, c.event.id), teams.publishTeams(c.organizer, c.event.id)])).toBe(1)
    expect(await teams.listTeams(c.people[0]!, c.event.id)).toHaveLength(2)
    await expect(draw(c)).rejects.toThrow('yeniden oluşturulamaz')
    expect(await db.emailOutbox.count({ where: { eventId: c.event.id, dedupeKey: { startsWith: 'takim:' } } })).toBe(6)
  })
  it('başka etkinliğin organizatörü takım kuramaz, göremez', async () => {
    const [c, other] = [await camp(4, 2), await camp(0, 0)]
    await expect(teams.createDraw(other.organizer, { eventId: c.event.id, method: 'RANDOM', onlyEligible: false })).rejects.toThrow('Etkinlik bulunamadı')
    expect(await teams.getTeamBoard(other.organizer, c.event.id)).toBeNull()
  })
  it('elle taşıma gerekçesiyle geçmişe yazılır; kişi iki takımda olamaz', async () => {
    const c = await published()
    await teams.moveMember(c.organizer, { eventId: c.event.id, userId: c.inA.id, teamId: c.b.id, category: '', reason: why })
    expect(await db.teamMember.findMany({ where: { eventId: c.event.id, userId: c.inA.id } })).toMatchObject([{ teamId: c.b.id }])
    expect(await db.teamChange.findMany({ where: { eventId: c.event.id } })).toMatchObject([{ fromNumber: 1, toNumber: 2, reason: why, actorId: c.organizer.id }])
    await expect(db.teamMember.create({ data: { teamId: c.a.id, eventId: c.event.id, userId: c.inA.id, category: 'PROGRAMMER' } })).rejects.toThrow()
    await expect(teams.moveMember(c.organizer, { eventId: c.event.id, userId: c.inA.id, teamId: c.b.id, category: '', reason: why })).rejects.toThrow('zaten bu takımda')
    await expect(work.getWorkspace(c.inA, c.a.id)).rejects.toThrow('Takım bulunamadı')
    expect((await work.getWorkspace(c.inA, c.b.id)).canEdit).toBe(true)
  })
  it('katılımcı olmayan biri veritabanından bile takıma eklenemez', async () => {
    const c = await published()
    const stranger = await makeUser()
    await expect(db.teamMember.create({ data: { teamId: c.a.id, eventId: c.event.id, userId: stranger.id, category: 'DESIGNER' } })).rejects.toThrow()
    await expect(teams.moveMember(c.organizer, { eventId: c.event.id, userId: stranger.id, teamId: c.a.id, category: 'DESIGNER', reason: why })).rejects.toThrow('katılımcısı değil')
  })
})

describe('ayrılan üye', () => {
  it('etkinlikten çıkarılınca takım, görev ve rol erişimi birlikte kapanır', async () => {
    const c = await published({ jam: true })
    await work.addTask(c.inA2, { teamId: c.a.id, title: 'Ses', assigneeId: c.inA.id })
    // Oturumu açık kalan kişinin elindeki eski rol listesi de işe yaramaz.
    const stale = c.inA
    await teams.removeParticipant(c.organizer, { eventId: c.event.id, userId: c.inA.id, reason: why })
    await expect(work.getWorkspace(stale, c.a.id)).rejects.toThrow('Takım bulunamadı')
    await expect(work.addTask(stale, { teamId: c.a.id, title: 'x', assigneeId: '' })).rejects.toThrow('Takım bulunamadı')
    expect((await reload(c.inA.id)).roles).toHaveLength(0)
    expect(await db.teamTask.findMany({ where: { teamId: c.a.id } })).toMatchObject([{ title: 'Ses', assigneeId: null }])
    expect(await db.teamChange.count({ where: { eventId: c.event.id, userId: c.inA.id } })).toBe(1)
  })
  it('rol yönetici ekranından alınırsa da üyelik biter ve geçmişe düşer', async () => {
    const c = await published()
    const admin = await makeUser([{ role: 'SYSTEM_ADMIN', eventId: null }])
    await revokeRole(admin.id, c.inA.roles[0]!.id)
    await expect(work.getWorkspace(c.inA, c.a.id)).rejects.toThrow('Takım bulunamadı')
    expect(await db.teamChange.findMany({ where: { eventId: c.event.id } })).toMatchObject([{ fromNumber: 1, toNumber: null, actorId: null }])
  })
})

describe('yaratıcı girdiler', () => {
  let c: Awaited<ReturnType<typeof camp>>
  let word: string, color: string
  beforeAll(async () => {
    c = await camp(4, 2)
    const types = await db.inputType.findMany({ where: { eventId: c.event.id } })
    word = types.find((t) => t.kind === 'WORD')!.id
    color = types.find((t) => t.kind === 'COLOR')!.id
  })
  const save = (user: { id: string; roles: never[] | (typeof c.people)[number]['roles'] }, v: Record<string, string>) => inputs.saveMyInputs(user, myInputsSchema.parse({ eventId: c.event.id, ...v }))

  it('eksik kaydedilir, düzenlenir, boşaltılınca silinir', async () => {
    const me = c.people[0]!
    expect(await save(me, { [`girdi_${word}_0`]: ' kök ', [`girdi_${color}_0`]: '#aabbcc' })).toEqual({ missing: 3 })
    expect(await save(me, { [`girdi_${word}_0`]: 'yankı', [`girdi_${color}_0`]: '' })).toEqual({ missing: 4 })
    expect((await inputs.getMyInputs(me, c.event.id))!.entries).toMatchObject([{ value: 'yankı' }])
  })
  it('bozuk renk, uzun kavram, fazladan alan ve katılımcı olmayan kişi reddedilir', async () => {
    const me = c.people[0]!
    await expect(save(me, { [`girdi_${color}_0`]: 'red;}' })).rejects.toMatchObject({ fields: { [`girdi_${color}_0`]: 'Geçerli bir renk seç.' } })
    await expect(save(me, { [`girdi_${word}_0`]: 'a'.repeat(41) })).rejects.toThrow()
    await expect(save(me, { [`girdi_${word}_2`]: 'üç' })).rejects.toThrow('Girdi alanı bulunamadı')
    await expect(save(me, { [`girdi_${randomUUID()}_0`]: 'x' })).rejects.toThrow('Girdi alanı bulunamadı')
    await expect(save(c.teacher, { [`girdi_${word}_0`]: 'x' })).rejects.toThrow('Etkinlik bulunamadı')
  })
  it('organizatör içeriği değil eksik sayısını görür; hatırlatma günde bir kez gider', async () => {
    const status = (await inputs.getInputStatus(c.organizer, c.event.id))!
    expect(status.total).toBe(5)
    expect(JSON.stringify(status)).not.toContain('yankı')
    expect(await inputs.getInputStatus(c.teacher, c.event.id)).toBeNull()
    await inputs.remindMissing(c.organizer, c.event.id)
    await inputs.remindMissing(c.organizer, c.event.id)
    expect(await db.emailOutbox.count({ where: { eventId: c.event.id, dedupeKey: { startsWith: 'girdi:' } } })).toBe(6)
  })
  it('yanıtlanmış tür silinemez', async () => {
    await expect(inputs.saveInputTypes(c.organizer, { eventId: c.event.id, inputsDue: null, liste: [] })).rejects.toThrow('silinemez')
  })
  it('son tarihten sonra kapanır; açıklanınca yalnızca takım içinde görünür', async () => {
    await db.event.update({ where: { id: c.event.id }, data: { inputsDue: from(-1) } })
    await expect(save(c.people[0]!, { [`girdi_${word}_0`]: 'geç' })).rejects.toThrow('son tarih geçti')
    await draw(c)
    await teams.publishTeams(c.organizer, c.event.id)
    const all = await db.team.findMany({ where: { eventId: c.event.id }, include: { members: true } })
    const mine = all.find((t) => t.members.some((m) => m.userId === c.people[0]!.id))!
    const other = all.find((t) => t !== mine)!
    const mate = c.people.find((p) => p.id !== c.people[0]!.id && mine.members.some((m) => m.userId === p.id))!
    const rival = c.people.find((p) => other.members.some((m) => m.userId === p.id))!
    expect((await work.getWorkspace(mate, mine.id)).inputs!.entries).toMatchObject([{ value: 'yankı' }])
    await expect(work.getWorkspace(rival, mine.id)).rejects.toThrow('Takım bulunamadı')
    expect((await work.getWorkspace(rival, other.id)).inputs!.entries).toHaveLength(0)
    expect((await work.getWorkspace(c.teacher, mine.id)).inputs).toBeNull()
  })
})

describe('jam teması ve süre', () => {
  it('saati gelmeden hiçbir yoldan okunamaz, gelince kendiliğinden açılır', async () => {
    const c = await published()
    const secret = `Gizli-${randomUUID()}`
    const revealAt = from(2)
    await jam.saveTheme(c.organizer, { eventId: c.event.id, title: secret, description: '', revealAt })
    expect(await jam.getRevealedTheme(c.event.id)).toBeNull()
    expect(await jam.getThemeForEdit(c.inA, c.event.id)).toBeNull()
    expect(await jam.getThemeForEdit(c.teacher, c.event.id)).toBeNull()
    expect((await jam.getThemeForEdit(c.organizer, c.event.id))!.title).toBe(secret)
    await jam.runThemeAnnouncements()
    const seen = [await work.getWorkspace(c.inA, c.a.id), await teams.listTeams(c.inA, c.event.id), await db.auditLog.findMany({ where: { eventId: c.event.id } }), await db.emailOutbox.findMany({ where: { eventId: c.event.id } })]
    expect(JSON.stringify(seen)).not.toContain(secret)
    expect(await jam.getRevealedTheme(c.event.id, new Date(+revealAt - 1))).toBeNull()
    expect((await jam.getRevealedTheme(c.event.id, revealAt))!.title).toBe(secret)
  })
  it('açıklanan tema değiştirilemez, duyurusu bir kez gider', async () => {
    const c = await published()
    await db.jamTheme.create({ data: { eventId: c.event.id, title: 'Açık', description: '', revealAt: from(-1) } })
    await expect(jam.saveTheme(c.organizer, { eventId: c.event.id, title: 'Yeni', description: '', revealAt: from(1) })).rejects.toThrow('artık değiştirilemez')
    await Promise.all([jam.runThemeAnnouncements(), jam.runThemeAnnouncements()])
    expect(await db.emailOutbox.count({ where: { eventId: c.event.id, dedupeKey: { startsWith: 'tema:' } } })).toBe(7)
  })
  it('uzatma sonuç tarihini geçemez, geçmişi kalır, jam başlamadan yapılmaz', async () => {
    const c = await published()
    const extend = (minutes: number) => jam.extendJam(c.organizer, { eventId: c.event.id, minutes, reason: why })
    await expect(extend(30)).rejects.toThrow('Jam başlamadan')
    await db.event.update({ where: { id: c.event.id }, data: { campEnds: from(-2), jamStarts: from(-1), jamEnds: from(1), resultsAt: from(3) } })
    await expect(extend(180)).rejects.toMatchObject({ fields: { minutes: expect.stringContaining('sonuç tarihini') } })
    const ends = await extend(60)
    expect(await db.jamExtension.findMany({ where: { eventId: c.event.id } })).toMatchObject([{ afterEnds: ends, reason: why }])
    // Genel ayarlardan gerekçesiz uzatma yolu da kapalıdır.
    const e = await db.event.findUniqueOrThrow({ where: { id: c.event.id } })
    const same = { eventId: e.id, name: 'Yeni ad', year: e.year, slug: e.slug, summary: '-', description: '-', location: '-', contactEmail: e.contactEmail, rules: [], listed: true, programmerQuota: 16, designerQuota: 8, correctionLimit: 1, transcriptKeepMonths: 12, personalKeepMonths: 36, applicationOpens: e.applicationOpens, applicationCloses: e.applicationCloses, campStarts: e.campStarts, campEnds: e.campEnds, jamStarts: e.jamStarts, jamEnds: e.jamEnds, resultsAt: e.resultsAt }
    await updateGeneral(c.organizer, same)
    await expect(updateGeneral(c.organizer, { ...same, jamEnds: from(2.5) })).rejects.toMatchObject({ fields: { jamEnds: expect.stringContaining('Jam sekmesinden') } })
    await expect(jam.extendJam(c.inA, { eventId: c.event.id, minutes: 5, reason: why })).rejects.toThrow('Etkinlik bulunamadı')
  })
})

describe('çalışma alanı', () => {
  it('jam bitince üyeler de yazamaz, okumaya devam eder', async () => {
    const c = await published({ jam: true })
    await work.addDevlog(c.inA, { teamId: c.a.id, title: 'İlk gün', body: 'Zıplama çalışıyor.' })
    await db.event.update({ where: { id: c.event.id }, data: { jamEnds: from(-0.01) } })
    const t = c.a.id
    const calls = [() => work.addDevlog(c.inA, { teamId: t, title: 'x', body: 'x' }), () => work.addTask(c.inA, { teamId: t, title: 'x', assigneeId: '' }), () => work.askSupport(c.inA, { teamId: t, title: 'x', body: 'x' }), () => teams.updateTeam(c.inA, { teamId: t, name: 'x', profile: '', repoUrl: '' })]
    for (const call of calls) await expect(call()).rejects.toThrow('Jam bittiği için')
    expect(await work.getWorkspace(c.inA, c.a.id)).toMatchObject({ canEdit: false, devlogs: [{ title: 'İlk gün' }] })
  })
  it('başka takım, eğitmen ve organizatör takım adına yazamaz', async () => {
    const c = await published({ jam: true })
    await work.addTask(c.inA, { teamId: c.a.id, title: 'Harita', assigneeId: '' })
    const task = await db.teamTask.findFirstOrThrow({ where: { teamId: c.a.id } })
    await expect(work.updateTask(c.inB, { taskId: task.id, status: 'DONE', assigneeId: '' })).rejects.toThrow('Takım bulunamadı')
    await expect(work.removeTask(c.inB, task.id)).rejects.toThrow('Takım bulunamadı')
    await expect(work.updateTask(c.teacher, { taskId: task.id, status: 'DONE', assigneeId: '' })).rejects.toThrow('yalnızca takım üyeleri')
    await expect(work.addTask(c.organizer, { teamId: c.a.id, title: 'x', assigneeId: '' })).rejects.toThrow('yalnızca takım üyeleri')
    await expect(work.addTask(c.inA, { teamId: c.a.id, title: 'x', assigneeId: c.inB.id })).rejects.toMatchObject({ fields: { assigneeId: 'Bu kişi takımda değil.' } })
  })
  it('devlog kaydını yalnızca yazan siler', async () => {
    const c = await published({ jam: true })
    await work.addDevlog(c.inA, { teamId: c.a.id, title: 'Kayıt', body: 'x' })
    const log = await db.devlog.findFirstOrThrow({ where: { teamId: c.a.id } })
    await expect(work.removeDevlog(c.inA2, log.id)).rejects.toThrow('kendi kaydını')
    await work.removeDevlog(c.inA, log.id)
  })
  it('destek talebini bir eğitmen üstlenir; başka takım göremez, yanıtlayamaz', async () => {
    const c = await published({ jam: true })
    const second = await makeUser([{ role: 'ASSISTANT', eventId: c.event.id }])
    await work.askSupport(c.inA, { teamId: c.a.id, title: 'Çarpışma', body: 'Karakter duvardan geçiyor.' })
    const row = await db.supportRequest.findFirstOrThrow({ where: { teamId: c.a.id } })
    expect(await work.listSupport(c.inB, c.event.id)).toBeNull()
    await expect(work.replySupport(c.inB, { requestId: row.id, body: 'x' })).rejects.toThrow('Takım bulunamadı')
    await expect(work.claimSupport(c.inA, row.id)).rejects.toThrow('yalnızca eğitmenler')
    expect(await winners([work.claimSupport(c.teacher, row.id), work.claimSupport(second, row.id)])).toBe(1)
    await work.replySupport(c.teacher, { requestId: row.id, body: 'Collider ekle.' })
    await work.resolveSupport(c.inA, row.id)
    expect(await work.listSupport(second, c.event.id)).toMatchObject([{ status: 'RESOLVED', messages: [{ body: 'Collider ekle.' }] }])
    await expect(work.replySupport(c.inA, { requestId: row.id, body: 'x' })).rejects.toThrow('çözüldü olarak kapandı')
  })
})

describe('GitHub deposu', () => {
  it('yalnızca github.com/hesap/depo kabul edilir', () => {
    expect(githubRepo('https://github.com/ornek/oyun.git')).toEqual({ owner: 'ornek', repo: 'oyun' })
    for (const bad of ['http://github.com/a/b', 'https://github.com/a', 'https://github.com.kotu.site/a/b', 'https://github.com/a/..', 'https://github.com/a/b/tree/main', 'javascript:alert(1)']) expect(githubRepo(bad)).toBeNull()
  })
  it('GitHub kapalıyken hata fırlatmaz', async () => {
    expect(await repoSummary({ owner: 'a', repo: 'b' }, () => Promise.reject(new Error('ağ')))).toEqual({ ok: false, reason: 'ulasilamadi' })
    expect(await repoSummary({ owner: 'a', repo: 'b' }, async () => new Response('', { status: 404 }))).toEqual({ ok: false, reason: 'yok' })
    expect(await repoSummary({ owner: 'a', repo: 'b' }, async () => new Response('{}', { status: 200 }))).toEqual({ ok: false, reason: 'ulasilamadi' })
  })
})

it('kopyalanan etkinlik takım ve girdi ayarlarını taşır, takımları taşımaz', async () => {
  const c = await published()
  await db.event.update({ where: { id: c.event.id }, data: { jamRules: ['Kural'] } })
  const id = await createEvent(c.organizer, { name: `Kopya ${randomUUID()}`, year: 2027, sourceId: c.event.id })
  expect(await db.event.findUnique({ where: { id }, include: { inputTypes: true, teams: true } })).toMatchObject({ teamCount: 2, teamProgrammers: 2, jamRules: ['Kural'], teamsPublishedAt: null, teams: [], inputTypes: [{ label: 'Kavram' }, { label: 'Renk' }, { label: 'Cümle' }] })
})
