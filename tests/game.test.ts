import { zipSync, strToU8, type Zippable } from 'fflate'
import sharp from 'sharp'
import { beforeAll, describe, expect, it } from 'vitest'
import * as games from '@/modules/game/games'
import { openPackage, typeOf } from '@/modules/game/package'
import { gameHeaders, playUrl, readAsset, readTicket } from '@/modules/game/play'
import { videoEmbed } from '@/modules/game/schema'
import * as jam from '@/modules/jam/jam'
import { getProgress } from '@/modules/jam/jam'
import { db } from '@/server/db'
import { jamming, makeUser, winners } from './helpers'

const HOUR = 3_600_000
const from = (h: number) => new Date(Date.now() + h * HOUR)
const why = 'Deneme gerekçesi'
const zip = (files: Record<string, string>) => zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)])) as Zippable)
const HTML = zip({ 'index.html': '<h1>oyun</h1>', 'js/a.js': 'let a=1' })
let png: Uint8Array
beforeAll(async () => { png = new Uint8Array(await sharp({ create: { width: 8, height: 8, channels: 3, background: '#f00' } }).png().toBuffer()) })

type World = Awaited<ReturnType<typeof jamming>>
const ready = async (c: World) => {
  await games.saveGame(c.inA, c.page(c.a, [c.inA, c.inA2]))
  await games.setGameImage(c.inA, c.a.id, 'cover', 'k.png', png)
}
const submit = (c: World, data: Uint8Array | null = HTML, downloadUrl = '') => games.submitVersion(c.inA, { teamId: c.a.id, notes: 'ilk', downloadUrl }, data && { name: 'oyun.zip', data })
const end = (c: World) => db.event.update({ where: { id: c.event.id }, data: { jamEnds: from(-1) } })
const theGame = (c: World) => db.game.findUniqueOrThrow({ where: { teamId: c.a.id }, include: { versions: { orderBy: { number: 'asc' } } } })

describe('oyun paketi', () => {
  it('index.html kökte veya tek klasörde ise oynanabilir', () => {
    expect(openPackage(HTML)).toMatchObject({ playable: true, files: [{ path: 'index.html' }, { path: 'js/a.js' }] })
    expect(openPackage(zip({ 'yapi/index.html': 'x', 'yapi/a.js': 'y', '__MACOSX/yapi/._a': 'z' })).files.map((f) => f.path)).toEqual(['index.html', 'a.js'])
    expect(openPackage(zip({ 'oyun.exe': 'MZ', 'oku.txt': 'x' }))).toEqual({ playable: false, files: [] })
  })
  it('klasör dışına çıkan yollar, ZIP olmayan ve bozuk dosyalar reddedilir', () => {
    for (const name of ['../a.html', 'a/../../b', '/etc/x', 'a\\b', 'C:x']) expect(() => openPackage(zip({ 'index.html': 'x', [name]: 'y' })), name).toThrow('geçersiz bir dosya yolu')
    expect(() => openPackage(strToU8('<html>'))).toThrow('ZIP dosyası olarak')
    expect(() => openPackage(HTML.slice(0, 60))).toThrow('açılamadı')
  })
  it('küçük görünüp açılınca büyüyen paket açılmadan reddedilir', () => {
    const bomb = zipSync({ 'index.html': new Uint8Array(61 * 1024 * 1024) })
    expect(bomb.byteLength).toBeLessThan(1024 * 1024)
    expect(() => openPackage(bomb)).toThrow('150 MB')
    expect(() => openPackage(zip(Object.fromEntries(Array.from({ length: 1001 }, (_, i) => [`${i}.txt`, 'x']))))).toThrow('en fazla 1000')
  })
  it('boyutunu olduğundan küçük bildiren paket belleği taşıramaz', () => {
    const data = zipSync({ 'index.html': new Uint8Array(1024 * 1024) })
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength)
    for (let i = 0; i < data.length - 4; i++) if (view.getUint32(i, true) === 0x02014b50) view.setUint32(i + 24, 10, true)
    let size = 0
    try { size = openPackage(data).files[0]!.data.byteLength } catch { /* reddedilmesi de uygundur */ }
    expect(size).toBeLessThanOrEqual(10)
  })
  it('sıkıştırılmış Unity dosyaları doğru türle sunulur; tanınmayan tür çalıştırılmaz', () => {
    expect(typeOf('Build/a.wasm.br')).toEqual({ type: 'application/wasm', encoding: 'br' })
    expect(typeOf('Build/a.js.gz')).toEqual({ type: 'text/javascript; charset=utf-8', encoding: 'gzip' })
    expect(typeOf('a.exe')).toEqual({ type: 'application/octet-stream' })
  })
  it('video adresi yalnızca bilinen sitelerden kurulur', () => {
    expect(videoEmbed('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=3')).toBe('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ')
    expect(videoEmbed('https://vimeo.com/123456789')).toContain('player.vimeo.com/video/123456789')
    for (const url of ['https://evil.test/watch?v=dQw4w9WgXcQ', 'javascript:alert(1)', 'https://www.youtube.com.evil.test/watch?v=dQw4w9WgXcQ']) expect(videoEmbed(url)).toBeNull()
  })
})

describe('oyun teslimi', () => {
  it('oyun sayfası, sürümler ve jüriye sunulan sürüm', async () => {
    const c = await jamming()
    await expect(submit(c)).rejects.toThrow('Önce oyun bilgilerini')
    await expect(games.saveGame(c.inA, c.page(c.a, [c.inA]))).rejects.toMatchObject({ fields: { [`gorev_${c.inA2.id}`]: 'Görevini yaz.' } })
    await games.saveGame(c.inA, c.page(c.a, [c.inA, c.inA2]))
    await expect(submit(c)).rejects.toThrow('kapak görseli')
    await games.setGameImage(c.inA, c.a.id, 'cover', 'k.png', png)
    await expect(submit(c, null)).rejects.toMatchObject({ fields: { downloadUrl: expect.any(String) } })
    expect(await submit(c)).toEqual({ number: 1, playable: true })
    await games.saveGame(c.inA2, c.page(c.a, [c.inA, c.inA2], { title: 'Kök 2' }))
    expect(await submit(c, null, 'https://ornek.test/oyun')).toEqual({ number: 2, playable: false })
    const g = await theGame(c)
    expect(g.finalVersionId).toBe(g.versions[1]!.id)
    expect(g.versions.map((v) => (v.snapshot as { title: string }).title)).toEqual(['Kök', 'Kök 2'])
    expect(await games.chooseFinal(c.inA, g.versions[0]!.id)).toBe(1)
    expect((await theGame(c)).finalVersionId).toBe(g.versions[0]!.id)
    await expect(db.gameVersion.update({ where: { id: g.versions[0]!.id }, data: { notes: 'x' } })).rejects.toThrow()
    await expect(db.gameVersion.delete({ where: { id: g.versions[1]!.id } })).rejects.toThrow()
  })
  it('aynı adı aynı anda kaydeden iki takım ayrı adres alır', async () => {
    const [x, y] = await Promise.all([jamming(), jamming()])
    for (let i = 0; i < 5; i++) {
      const title = `Aynı Ad ${crypto.randomUUID().slice(0, 8)}`
      const save = (c: World) => { const p = c.page(c.a, [c.inA, c.inA2]); return games.saveGame(c.inA, { ...p, data: { ...p.data, title } }) }
      await Promise.all([save(x), save(y)])
      const slugs = await db.game.findMany({ where: { title }, select: { slug: true } })
      expect(new Set(slugs.map((s) => s.slug)).size).toBe(2)
    }
  })

  it('PDF 26/13: süre dolunca teslim, düzenleme, görsel ve sürüm seçimi kapanır; veritabanı da reddeder', async () => {
    const c = await jamming()
    await ready(c)
    await submit(c)
    await submit(c, null, 'https://ornek.test/2')
    await end(c)
    const g = await theGame(c)
    for (const call of [() => submit(c), () => games.saveGame(c.inA, c.page(c.a, [c.inA, c.inA2])), () => games.setGameImage(c.inA, c.a.id, 'shot', 'a.png', png), () => games.chooseFinal(c.inA, g.versions[0]!.id)]) await expect(call()).rejects.toThrow('Teslim süresi')
    await expect(db.gameVersion.create({ data: { gameId: g.id, number: 3, notes: 'x', downloadUrl: 'https://a.test', snapshot: {}, submittedById: c.inA.id } })).rejects.toThrow('Teslim süresi doldu')
    await expect(db.game.update({ where: { id: g.id }, data: { title: 'Sonradan' } })).rejects.toThrow('Teslim süresi doldu')
    await expect(db.game.update({ where: { id: g.id }, data: { finalVersionId: g.versions[0]!.id } })).rejects.toThrow('Teslim süresi doldu')
  })
  it('ek süre yalnızca o takıma, gerekçesiyle ve kayda geçerek açılır', async () => {
    const c = await jamming()
    await ready(c)
    await submit(c)
    await end(c)
    await expect(games.allowLate(c.inA, { teamId: c.a.id, until: from(1), reason: why })).rejects.toThrow('bulunamadı')
    await expect(games.allowLate(c.organizer, { teamId: c.a.id, until: from(72), reason: why })).rejects.toMatchObject({ fields: { until: expect.stringContaining('Sonuç tarihinden önce') } })
    await games.allowLate(c.organizer, { teamId: c.a.id, until: from(1), reason: why })
    expect((await submit(c)).number).toBe(2)
    await expect(games.saveGame(c.inB, c.page(c.b, [c.inB, c.people[3]!]))).rejects.toThrow('Teslim süresi')
    expect(await db.auditLog.count({ where: { eventId: c.event.id, action: 'oyun.ek_sure' } })).toBe(1)
    await expect(games.setPublished(c.organizer, (await theGame(c)).id, true)).rejects.toThrow('hâlâ değiştirebiliyor')
  })
  it('eşzamanlı teslimler ayrı numara alır, iki üye aynı anda sayfayı açabilir', async () => {
    const c = await jamming()
    await ready(c)
    expect(await winners([submit(c), submit(c), submit(c)])).toBe(3)
    expect((await theGame(c)).versions.map((v) => v.number)).toEqual([1, 2, 3])
  })
  it('başka takım, dışarıdan biri ve jam öncesi teslim edemez', async () => {
    const c = await jamming()
    const input = c.page(c.a, [c.inA, c.inA2])
    await expect(games.saveGame(c.inB, input)).rejects.toThrow('Takım bulunamadı')
    await expect(games.saveGame(c.organizer, input)).rejects.toThrow('yalnızca takım üyeleri')
    await expect(games.saveGame(c.judge, input)).rejects.toThrow('Takım bulunamadı')
    await db.event.update({ where: { id: c.event.id }, data: { jamStarts: from(1) } })
    await expect(games.saveGame(c.inA, input)).rejects.toThrow('jam başlayınca')
  })
  it('izleme tablosu teslim durumunu gösterir', async () => {
    const c = await jamming()
    await ready(c)
    await submit(c)
    const rows = await getProgress(c.organizer, c.event.id)
    expect(rows.map((r) => r.game?.finalVersion?.number ?? null)).toEqual([1, null])
  })
})

describe('yayın ve erişim', () => {
  it('oyunu kim, ne zaman görebilir', async () => {
    const c = await jamming()
    await ready(c)
    await submit(c)
    await submit(c)
    const g = await theGame(c)
    const [old, final] = [g.versions[0]!.id, g.versions[1]!.id]
    const sees = async (actor: Parameters<typeof games.readGameFile>[1], id: string) => games.readGameFile(id, actor).then(() => true, () => false)
    const image = (actor: Parameters<typeof games.readGameFile>[1]) => games.readGameImage(g.coverId!, async () => actor).then((r) => r.open, () => null)
    const stranger = await makeUser([], 'x')
    // Jam sürerken: takım ve organizatör
    expect([await sees(c.inA, old), await sees(c.organizer, final), await sees(c.inB, final), await sees(c.judge, final), await sees(stranger, final), await sees(null, final)]).toEqual([true, true, false, false, false, false])
    expect(await games.getPublicGame(g.slug)).toBeNull()
    await end(c)
    // Süre dolunca jüri yalnızca kendisine sunulan sürümü görür
    expect([await sees(c.judge, final), await sees(c.judge, old), await sees(stranger, final)]).toEqual([true, false, false])
    expect([await image(null), await image(c.judge), await image(c.inB)]).toEqual([null, false, null])
    await expect(games.setPublished(c.inA, g.id, true)).rejects.toThrow('bulunamadı')
    await games.setPublished(c.organizer, g.id, true)
    expect([await sees(null, final), await sees(null, old), await image(null)]).toEqual([true, false, true])
    expect((await games.getPublicGame(g.slug))?.title).toBe('Kök')
    await games.setPublished(c.organizer, g.id, false)
    expect([await sees(null, final), await games.getPublicGame(g.slug)]).toEqual([false, null])
  })
  it('sürümü olmayan oyun yayınlanamaz; yayından sonra süre uzatılamaz', async () => {
    const c = await jamming()
    await ready(c)
    await end(c)
    await expect(games.publishAll(c.organizer, c.event.id)).rejects.toThrow('hazır oyun yok')
    await expect(games.setPublished(c.organizer, (await theGame(c)).id, true)).rejects.toThrow('sürümü olmayan')
    const d = await jamming()
    await ready(d)
    await submit(d)
    await end(d)
    expect(await games.publishAll(d.organizer, d.event.id)).toBe(1)
    await expect(jam.extendJam(d.organizer, { eventId: d.event.id, minutes: 120, reason: why })).rejects.toThrow('süre uzatılamaz')
    await expect(games.allowLate(d.organizer, { teamId: d.a.id, until: from(1), reason: why })).rejects.toThrow('Yayındaki oyuna')
  })
  it('oynatma imzası: süreli, değiştirilemez, yalnızca o sürümün dosyaları', async () => {
    const c = await jamming()
    await ready(c)
    await submit(c)
    const id = (await theGame(c)).versions[0]!.id
    const url = new URL(playUrl(id))
    expect(url.origin).not.toBe(new URL(process.env.APP_URL!).origin)
    const ticket = url.pathname.split('/')[2]!
    expect(readTicket(ticket)).toBe(id)
    expect(readTicket(ticket, Date.now() + 8 * HOUR)).toBeNull()
    expect(readTicket(ticket.replace(id, c.a.id))).toBeNull()
    expect(readTicket(ticket.replace(/\.(\d)/, '.9'))).toBeNull()
    expect(new TextDecoder().decode((await readAsset(ticket, 'index.html')).data)).toBe('<h1>oyun</h1>')
    await expect(readAsset(ticket, '../index.html')).rejects.toThrow('bulunamadı')
    const csp = gameHeaders()['Content-Security-Policy']
    expect(csp).toContain('sandbox allow-scripts')
    expect(csp).not.toContain('allow-same-origin')
  })
})
