import { randomBytes, randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { storage, supabaseStorage, type Storage } from '@/server/storage'
import { dropStaleParts, fileBody, PART_BYTES, putPart, readUpload } from '@/server/upload'
import { startFakeStorage } from './sahte-depo'

const MB = 1024 * 1024
/** Dosyayı tarayıcının yaptığı gibi böler. */
async function send(userId: string, data: Uint8Array, id: string = randomUUID()) {
  const parts = Math.ceil(data.length / PART_BYTES)
  for (let i = 0; i < parts; i++) await putPart(userId, id, i, data.slice(i * PART_BYTES, (i + 1) * PART_BYTES))
  return { id, name: 'oyun.zip', size: data.length, parts }
}
function form(list: unknown, max = 50 * MB, userId = '') {
  const body = new FormData()
  body.set('parcalar', typeof list === 'string' ? list : JSON.stringify(list))
  body.set('not', 'ilk')
  return readUpload(new Request('http://x', { method: 'POST', body, headers: { 'content-length': '500' } }), userId, max, 'Çok büyük')
}

describe('parçalı yükleme', () => {
  it('parçalar aynı dosyaya dönüşür ve geçici kopyalar silinir', async () => {
    const user = randomUUID(), data = new Uint8Array(randomBytes(8 * MB + 7))
    const result = await form([await send(user, data)], undefined, user)
    const file = result.get('dosya') as File
    expect(Buffer.compare(Buffer.from(await file.arrayBuffer()), data)).toBe(0)
    expect([file.name, result.get('not'), result.has('parcalar')]).toEqual(['oyun.zip', 'ilk', false])
    expect(await storage.list(`parca/${user}`)).toEqual([])
  })

  it('başkasının parçası kullanılamaz; eksik, uydurma ve sınırı aşan liste reddedilir', async () => {
    const user = randomUUID(), item = await send(user, new Uint8Array(randomBytes(4 * MB)))
    await expect(form([item], undefined, randomUUID())).rejects.toThrow('ulaşmadı')
    await expect(form([item], 3 * MB, user)).rejects.toThrow('Çok büyük')
    for (const bad of ['{', '[]', [{ ...item, id: '../../.env' }], [{ ...item, parts: 25 }], [{ ...item, parts: 20 }, { ...item, parts: 20 }]]) await expect(form(bad, undefined, user)).rejects.toThrow('okunamadı')
    await expect(form([{ ...item, size: 10 }], undefined, user)).rejects.toThrow('ulaşmadı')
  })

  it('yarım bırakılan parçalar depoyu dolduramaz, bir gün sonra silinir', async () => {
    const user = randomUUID()
    for (let i = 0; i < 24; i++) await putPart(user, randomUUID(), 0, new Uint8Array(1))
    await expect(putPart(user, randomUUID(), 0, new Uint8Array(1))).rejects.toThrow('Yarım kalan')
    await expect(putPart(randomUUID(), randomUUID(), 0, new Uint8Array(PART_BYTES + 1))).rejects.toThrow('geçersiz')
    expect(await dropStaleParts(new Date(Date.now() + 23 * 3_600_000)).then(() => storage.list(`parca/${user}`))).toHaveLength(24)
    await dropStaleParts(new Date(Date.now() + 25 * 3_600_000))
    expect(await storage.list(`parca/${user}`)).toEqual([])
  })

  it('büyük yanıt akışla ve eksiksiz gider', async () => {
    const data = new Uint8Array(randomBytes(5 * MB + 3))
    expect(fileBody(data)).toBeInstanceOf(ReadableStream)
    expect(Buffer.compare(Buffer.from(await new Response(fileBody(data)).arrayBuffer()), data)).toBe(0)
  })
})

describe('Supabase deposu', () => {
  let fake: Awaited<ReturnType<typeof startFakeStorage>>, remote: Storage
  beforeAll(async () => { fake = await startFakeStorage('gizli'); remote = supabaseStorage(fake.url, 'gizli', 'ozel') })
  afterAll(() => fake.stop())

  it('yerel klasörle aynı davranır', async () => {
    for (const s of [storage, remote]) {
      const id = randomUUID(), key = `parca/${id}-0`
      await s.put(key, new Uint8Array([1, 2, 3, 4]))
      expect([...(await s.get(key))]).toEqual([1, 2, 3, 4])
      expect([...(await s.get(key, { from: 1, to: 2 }))]).toEqual([2, 3])
      await expect(s.put(key, new Uint8Array([9]))).rejects.toThrow()
      expect((await s.list(`parca/${id}`)).map((f) => f.key)).toEqual([key])
      await s.remove(key); await s.remove(key)
      await expect(s.get(key)).rejects.toThrow()
      await expect(async () => s.get('../gizli')).rejects.toThrow('Geçersiz')
    }
  })

  it('kısa kesintide yeniden dener, uzun kesintide anlaşılır hata verir', async () => {
    const key = `test/${randomUUID()}`
    fake.state.failures = 1
    await remote.put(key, new Uint8Array([1]))
    Object.assign(fake.state, { failures: 2, calls: 0 })
    await expect(remote.get(key)).rejects.toMatchObject({ status: 503 })
    expect(fake.state.calls).toBe(2)
  })
})
