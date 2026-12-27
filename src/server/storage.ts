import { randomUUID } from 'node:crypto'
import { mkdir, open, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { env } from './env'
import { AppError } from './errors'

type Range = { from: number; to: number }
type Bytes = Uint8Array<ArrayBuffer>
/** Özel dosya deposu. Adresi dışarı verilmez; her dosya yetki denetiminden sonra sunucudan geçer. */
export interface Storage {
  put(key: string, data: Uint8Array): Promise<void>
  /** Aralık verilirse yalnızca o baytlar okunur (iki uç dahil). */
  get(key: string, range?: Range): Promise<Bytes>
  remove(key: string): Promise<void>
  /** "klasör/ön-ek" ile başlayan dosyalar, en çok 1000 tane. */
  list(prefix: string): Promise<{ key: string; at: Date }[]>
}

/** Anahtarları sunucu üretir; yine de klasör dışına çıkış burada da engellenir. */
function check(key: string, prefix = false) {
  if (!(prefix ? /^[a-z0-9-]+\/[a-z0-9-]*$/ : /^[a-z0-9-]+\/[a-z0-9-]+$/).test(key)) throw new Error('Geçersiz depo anahtarı')
  return key
}

/** Geliştirme ve test: bilgisayardaki klasör. */
function localStorage(): Storage {
  // Yoksay işareti olmadan paketleyici bu klasörü tarayıp özel dosyaları yayın paketine ekliyordu.
  const root = path.join(/* turbopackIgnore: true */ process.cwd(), process.env.STORAGE_DIR ?? 'storage/private')
  const at = (key: string) => path.join(/* turbopackIgnore: true */ root, check(key))
  return {
    async put(key, data) {
      const file = at(key)
      await mkdir(path.dirname(file), { recursive: true })
      await writeFile(file, data, { flag: 'wx' })
    },
    async get(key, range) {
      if (!range) return new Uint8Array(await readFile(at(key)))
      const file = await open(at(key))
      try {
        const data = new Uint8Array(range.to - range.from + 1)
        return data.slice(0, (await file.read(data, 0, data.length, range.from)).bytesRead)
      } finally { await file.close() }
    },
    remove: async (key) => rm(at(key), { force: true }),
    async list(prefix) {
      const [folder, start] = check(prefix, true).split('/') as [string, string]
      const names = await readdir(path.join(/* turbopackIgnore: true */ root, folder)).catch(() => [] as string[])
      const found = await Promise.all(names.filter((n) => n.startsWith(start)).slice(0, 1000).map(async (n) => ({ key: `${folder}/${n}`, info: await stat(at(`${folder}/${n}`)).catch(() => null) })))
      return found.flatMap((f) => (f.info ? [{ key: f.key, at: f.info.mtime }] : []))
    },
  }
}

/** Üretim: Supabase Storage'da herkese kapalı bir kova. Anahtar yalnızca sunucudadır. */
export function supabaseStorage(url: string, secret: string, bucket: string): Storage {
  async function call(method: string, where: string, body?: BodyInit, headers: Record<string, string> = {}) {
    // Depo yanıt vermezse istek sonsuza kadar beklemez; kısa kesintide bir kez daha denenir.
    for (let attempt = 1; ; attempt++) {
      const response = await fetch(`${url}/storage/v1/object/${where}`, { method, body, headers: { apikey: secret, Authorization: `Bearer ${secret}`, ...headers }, cache: 'no-store', signal: AbortSignal.timeout(30_000) }).catch(() => null)
      if (response && response.status < 500 && response.status !== 429) return response
      if (attempt === 2) {
        console.error('[depo] Supabase yanıt vermedi:', method, response?.status ?? 'bağlantı yok')
        throw new AppError('UNAVAILABLE', 'Dosya deposuna şu an ulaşılamıyor. Birkaç dakika sonra yeniden dene.')
      }
      await response?.body?.cancel()
      await new Promise((r) => setTimeout(r, 400))
    }
  }
  const must = (r: Response, what: string) => { if (!r.ok) throw new Error(`Depo ${what} başarısız: ${r.status}`); return r }
  return {
    async put(key, data) { must(await call('POST', `${bucket}/${check(key)}`, new Blob([data as Bytes]), { 'Content-Type': 'application/octet-stream', 'x-upsert': 'false' }), 'yazma') },
    async get(key, range) {
      const r = must(await call('GET', `authenticated/${bucket}/${check(key)}`, undefined, range ? { Range: `bytes=${range.from}-${range.to}` } : {}), 'okuma')
      const data = new Uint8Array(await r.arrayBuffer())
      return range && r.status === 200 ? data.slice(range.from, range.to + 1) : data
    },
    async remove(key) { const r = await call('DELETE', `${bucket}/${check(key)}`); if (r.status !== 400 && r.status !== 404) must(r, 'silme') },
    async list(prefix) {
      const [folder, search] = check(prefix, true).split('/') as [string, string]
      const rows = (await must(await call('POST', `list/${bucket}`, JSON.stringify({ prefix: folder, search, limit: 1000 }), { 'Content-Type': 'application/json' }), 'listeleme').json()) as { name: string; created_at: string | null }[]
      return rows.filter((r) => r.name.startsWith(search) && r.created_at).map((r) => ({ key: `${folder}/${r.name}`, at: new Date(r.created_at!) }))
    },
  }
}

let chosen: Storage | undefined
/** Hangi deponun kullanılacağını ortam belirler; geri kalan kod farkı bilmez. */
function pick() {
  if (chosen) return chosen
  if (!process.env.SUPABASE_URL) return (chosen = localStorage())
  const e = env()
  return (chosen = supabaseStorage(e.SUPABASE_URL!, e.SUPABASE_SECRET_KEY!, e.STORAGE_BUCKET))
}
export const storage: Storage = {
  put: (key, data) => pick().put(key, data),
  get: (key, range) => pick().get(key, range),
  remove: (key) => pick().remove(key),
  list: (prefix) => pick().list(prefix),
}

/** Tahmin edilemeyen, kullanıcı girdisi içermeyen depo anahtarı. */
export const newKey = (folder: string) => `${folder}/${randomUUID()}`
