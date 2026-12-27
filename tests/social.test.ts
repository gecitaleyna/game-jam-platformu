import sharp from 'sharp'
import { describe, expect, it } from 'vitest'
import { dropLocation, videoType } from '@/modules/social/media'
import * as mod from '@/modules/social/moderation'
import * as posts from '@/modules/social/posts'
import { filterSchema, postSchema } from '@/modules/social/schema'
import { db } from '@/server/db'
import { toWebp } from '@/server/image'
import { storage } from '@/server/storage'
import { jamming, makeCamp, makeUser, winners } from './helpers'

const photo = async (width = 1800) => ({ name: 'foto.jpg', data: new Uint8Array(await sharp({ create: { width, height: 1200, channels: 3, background: '#e85' } }).withExif({ IFD3: { GPSLatitude: '39/1 38/1 0/1' } }).jpeg().toBuffer()) })
const input = (eventId: string, o: Record<string, string> = {}) => postSchema.parse({ eventId, caption: 'İlk gün', visibility: 'EVENT', ...o })
const all = filterSchema.parse({})
const share = async (c: Awaited<ReturnType<typeof makeCamp>>, o: Record<string, string> = {}, who = c.people[0]!) => (await posts.createPost(who, input(c.event.id, o), [await photo()])).id
const ids = async (p: Promise<{ rows: { id: string }[] } | null>) => (await p)?.rows.map((r) => r.id)
const bad = (postId: string, reason: 'OFFENSIVE' | 'PRIVACY' = 'OFFENSIVE') => ({ postId, commentId: null, reason, note: '' })

describe('paylaşım', () => {
  it('fotoğraf iki boyda, konum bilgisi olmadan saklanır', async () => {
    const c = await makeCamp(1)
    const id = await share(c)
    const media = await db.postMedia.findFirstOrThrow({ where: { postId: id }, include: { file: true, thumb: true } })
    expect([media.width, media.height]).toEqual([1600, 1067])
    const full = await sharp(await storage.get(media.file.storageKey)).metadata()
    const thumb = await sharp(await storage.get(media.thumb!.storageKey)).metadata()
    expect([full.format, full.exif, thumb.width]).toEqual(['webp', undefined, 560])
  })
  it('jüri ve dışarıdaki kişi paylaşamaz; başka etkinlikten kişi, takım ve albüm eklenemez', async () => {
    const [c, other] = [await jamming(), await jamming()]
    const files = [await photo()]
    for (const who of [c.judge, other.inA, await makeUser()]) await expect(posts.createPost(who, input(c.event.id), files)).rejects.toThrow('bulunamadı')
    const album = await db.album.create({ data: { eventId: other.event.id, title: 'Öteki' } })
    await expect(posts.createPost(c.inA, input(c.event.id, { people: other.inA.id }), files)).rejects.toThrow('kişiler')
    await expect(posts.createPost(c.inA, input(c.event.id, { teams: other.a.id }), files)).rejects.toThrow('takımları')
    await expect(posts.createPost(c.inA, input(c.event.id, { albumId: album.id }), files)).rejects.toThrow('Albüm')
    expect(await db.post.count({ where: { eventId: c.event.id } })).toBe(0)
    const { id } = await posts.createPost(c.inA, input(c.event.id), files)
    await expect(db.postTeam.create({ data: { postId: id, teamId: other.a.id } })).rejects.toThrow()
    await expect(db.post.update({ where: { id }, data: { albumId: album.id } })).rejects.toThrow()
  })
  it('görsel sanılan başka dosya ve boş paylaşım reddedilir', async () => {
    const c = await makeCamp(1)
    const make = (files: { name: string; data: Uint8Array }[]) => posts.createPost(c.people[0]!, input(c.event.id), files)
    await expect(make([])).rejects.toThrow('En az bir')
    await expect(make([{ name: 'a.jpg', data: new TextEncoder().encode('<svg onload=alert(1)>') }])).rejects.toThrow('geçerli')
  })
  it('aynı anda gelen bozuk SVG dosyaları sunucuyu düşürmez', async () => {
    const svg = new TextEncoder().encode('<svg onload=alert(1)>')
    for (let i = 0; i < 40; i++) expect((await Promise.allSettled(Array.from({ length: 4 }, () => toWebp(svg, 500)))).every((r) => r.status === 'rejected')).toBe(true)
  })
  it('silince dosyalar da gider, başkası silemez', async () => {
    const c = await makeCamp(2)
    const id = await share(c)
    const { file } = await db.postMedia.findFirstOrThrow({ where: { postId: id }, include: { file: true } })
    await expect(posts.deletePost(c.people[1]!, id)).rejects.toThrow('kendi')
    await expect(posts.deletePost(c.organizer, id)).rejects.toThrow('kendi')
    await posts.deletePost(c.people[0]!, id)
    await expect(storage.get(file.storageKey)).rejects.toThrow()
    expect(await db.storedFile.count({ where: { eventId: c.event.id } })).toBe(0)
  })
  it('arşivlenen etkinlikte yeni paylaşım, yorum ve beğeni olmaz', async () => {
    const c = await makeCamp(1)
    const id = await share(c)
    await db.event.update({ where: { id: c.event.id }, data: { status: 'ARCHIVED' } })
    await expect(share(c)).rejects.toThrow('kapalı')
    await expect(posts.addComment(c.people[0]!, { postId: id, body: 'x' })).rejects.toThrow('kapalı')
    expect(await ids(posts.listPosts(c.people[0]!, c.event.id, all))).toEqual([id])
  })
})

describe('görünürlük', () => {
  it('etkinliğe özel paylaşım ve dosyası dışarıya kapalıdır', async () => {
    const [c, other] = [await makeCamp(1), await makeCamp(1)]
    const id = await share(c)
    const { fileId } = await db.postMedia.findFirstOrThrow({ where: { postId: id } })
    expect(await ids(posts.listPublicPosts(c.event.id, all))).toEqual([])
    expect(await posts.listPosts(other.people[0]!, c.event.id, all)).toBeNull()
    expect(await posts.getPost(other.people[0]!, c.event.id, id)).toBeNull()
    for (const who of [null, other.people[0]!]) await expect(posts.readPostFile(fileId, async () => who)).rejects.toThrow('bulunamadı')
    expect((await posts.readPostFile(fileId, async () => c.people[0]!)).open).toBe(false)
    await expect(posts.setLike(other.people[0]!, id, true)).rejects.toThrow('bulunamadı')
  })
  it('herkese açık paylaşım onaydan önce görünmez; metni değişince onay düşer', async () => {
    const c = await makeCamp(1)
    const id = await share(c, { visibility: 'PUBLIC' })
    const { fileId } = await db.postMedia.findFirstOrThrow({ where: { postId: id } })
    await expect(posts.readPostFile(fileId, async () => null)).rejects.toThrow('bulunamadı')
    await expect(mod.moderate(c.people[0]!, { postId: id, decision: 'APPROVE', note: '' })).rejects.toThrow('bulunamadı')
    await mod.moderate(c.organizer, { postId: id, decision: 'APPROVE', note: '' })
    expect(await ids(posts.listPublicPosts(c.event.id, all))).toEqual([id])
    expect((await posts.readPostFile(fileId, async () => null)).open).toBe(true)
    await posts.editPost(c.people[0]!, { postId: id, caption: 'Bambaşka', albumId: null, visibility: 'PUBLIC' })
    expect(await ids(posts.listPublicPosts(c.event.id, all))).toEqual([])
  })
  it('gün süzgeci Türkiye saatine göre çalışır', async () => {
    const c = await makeCamp(1)
    const id = await share(c)
    await db.post.update({ where: { id }, data: { createdAt: new Date('2026-05-10T22:30:00Z') } })
    const on = (gun: string) => ids(posts.listPosts(c.people[0]!, c.event.id, filterSchema.parse({ gun })))
    expect([await on('2026-05-10'), await on('2026-05-11')]).toEqual([[], [id]])
    expect((await posts.filterOptions(c.event.id, false)).days).toEqual(['2026-05-11'])
  })
})

describe('beğeni, yorum ve etiket', () => {
  it('aynı anda gelen beğeniler bir kez sayılır', async () => {
    const c = await makeCamp(2)
    const id = await share(c)
    await Promise.all(Array.from({ length: 6 }, () => posts.setLike(c.people[1]!, id, true)))
    expect(await db.postLike.count({ where: { postId: id } })).toBe(1)
  })
  it('etiketlenen ve yorum yazılan kişi bildirim alır, etiketini kendi kaldırır', async () => {
    const c = await makeCamp(2)
    const id = await share(c, { people: c.people[1]!.id })
    await posts.addComment(c.people[1]!, { postId: id, body: 'Çok güzel' })
    expect(await db.notification.findMany({ where: { eventId: c.event.id }, orderBy: { createdAt: 'asc' }, select: { userId: true } })).toEqual([{ userId: c.people[1]!.id }, { userId: c.people[0]!.id }])
    await posts.untagMe(c.people[1]!, id)
    expect(await db.postPerson.count({ where: { postId: id } })).toBe(0)
  })
  it('başkasının yorumu silinemez', async () => {
    const c = await makeCamp(2)
    const id = await share(c)
    await posts.addComment(c.people[1]!, { postId: id, body: 'x' })
    const { id: commentId } = await db.postComment.findFirstOrThrow({ where: { postId: id } })
    await expect(posts.deleteComment(c.people[0]!, commentId)).rejects.toThrow('kendi')
  })
})

describe('bildirim ve moderasyon', () => {
  it('üç ayrı kişi bildirince gizlenir; organizatör uygun derse geri gelir ve yeni bildirimle kendiliğinden kapanmaz', async () => {
    const c = await makeCamp(8)
    const id = await share(c)
    const visible = async () => (await ids(posts.listPosts(c.people[7]!, c.event.id, all)))!.length === 1
    expect(await winners([posts.report(c.people[1]!, bad(id)), posts.report(c.people[1]!, bad(id))])).toBe(1)
    await posts.report(c.people[2]!, bad(id))
    expect(await visible()).toBe(true)
    expect(await posts.report(c.people[3]!, bad(id))).toBe(true)
    expect(await visible()).toBe(false)
    const { fileId } = await db.postMedia.findFirstOrThrow({ where: { postId: id } })
    await expect(posts.readPostFile(fileId, async () => c.people[7]!)).rejects.toThrow('bulunamadı')
    await mod.moderate(c.organizer, { postId: id, decision: 'KEEP', note: '' })
    for (const p of c.people.slice(4, 7)) await posts.report(p, bad(id))
    expect(await visible()).toBe(true)
  })
  it('görselde etiketli kişi kaldırılmasını isterse hemen gizlenir, etiketsiz kişinin isteği sıraya girer', async () => {
    const c = await makeCamp(3)
    const id = await share(c, { people: c.people[1]!.id })
    expect(await posts.report(c.people[2]!, bad(id, 'PRIVACY'))).toBe(false)
    expect(await posts.report(c.people[1]!, bad(id, 'PRIVACY'))).toBe(true)
    expect(await mod.getWall(c.organizer, c.event.id)).toEqual([])
  })
  it('kaldırma nedenle yapılır ve sahibine bildirilir; başka etkinliğin organizatörü karışamaz', async () => {
    const [c, other] = [await makeCamp(1), await makeCamp(0)]
    const id = await share(c)
    await expect(mod.moderate(c.organizer, { postId: id, decision: 'HIDE', note: '' })).rejects.toThrow()
    await expect(mod.moderate(other.organizer, { postId: id, decision: 'HIDE', note: 'x' })).rejects.toThrow('bulunamadı')
    expect(await mod.getModeration(other.organizer, c.event.id)).toBeNull()
    await expect(mod.getWall(c.people[0]!, c.event.id)).rejects.toThrow('bulunamadı')
    await mod.moderate(c.organizer, { postId: id, decision: 'HIDE', note: 'Kişisel bilgi var' })
    expect(await db.notification.findFirst({ where: { userId: c.people[0]!.id } })).toMatchObject({ body: 'Kişisel bilgi var' })
    await expect(posts.editPost(c.people[0]!, { postId: id, caption: 'x', albumId: null, visibility: 'EVENT' })).rejects.toThrow('düzenlenemez')
  })
  it('albüm silinince paylaşımlar kalır', async () => {
    const c = await makeCamp(1)
    await mod.saveAlbum(c.organizer, { eventId: c.event.id, albumId: null, title: 'Kamp' })
    await expect(mod.saveAlbum(c.organizer, { eventId: c.event.id, albumId: null, title: 'Kamp' })).rejects.toThrow()
    const album = await db.album.findFirstOrThrow({ where: { eventId: c.event.id } })
    const id = await share(c, { albumId: album.id })
    await mod.deleteAlbum(c.organizer, album.id)
    expect(await db.post.findUnique({ where: { id } })).toMatchObject({ albumId: null })
  })
})

it('video türü içerikten anlaşılır ve konum sıfırlanır', () => {
  const mp4 = new Uint8Array(Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypmp42....©xyz+39.6484+027.8826/son', 'latin1')]))
  expect([videoType(mp4), videoType(new TextEncoder().encode('<html><body>'))]).toEqual(['video/mp4', null])
  const clean = Buffer.from(dropLocation(mp4)).toString('latin1')
  expect([clean.includes('39.6484'), clean.includes('+00.0000+000.0000/son'), clean.length]).toEqual([false, true, mp4.length])
})
