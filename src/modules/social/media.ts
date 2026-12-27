import { sha256 } from '@/server/crypto'
import { AppError } from '@/server/errors'
import { toWebp } from '@/server/image'
import { newKey, storage } from '@/server/storage'
import { MAX_VIDEO_BYTES } from './schema'

const LOCATION = /[+-]\d{2}\.\d{3,8}[+-]\d{3}\.\d{3,8}/g

/** Telefonlar videonun içine çekildiği yerin koordinatını yazar. Dosyanın boyu değişmeden rakamlar sıfırlanır. */
export function dropLocation(data: Uint8Array) {
  const buffer = Buffer.from(data)
  for (const m of buffer.toString('latin1').matchAll(LOCATION)) buffer.write(m[0].replace(/\d/g, '0'), m.index, 'latin1')
  return new Uint8Array(buffer)
}

/** Tür, dosya adından değil içeriğin ilk baytlarından anlaşılır. */
export function videoType(d: Uint8Array) {
  const text = (from: number, to: number) => String.fromCharCode(...d.subarray(from, to))
  if (text(4, 8) === 'ftyp' && /^(isom|iso[2-9]|mp4[12]|avc1|M4V |MSNV|dash)$/.test(text(8, 12))) return 'video/mp4'
  if (d[0] === 0x1a && d[1] === 0x45 && d[2] === 0xdf && d[3] === 0xa3 && text(0, 64).includes('webm')) return 'video/webm'
  return null
}

type Stored = { storageKey: string; mime: string; size: number; sha256: string }
export type Prepared = { kind: 'IMAGE' | 'VIDEO'; name: string; full: Stored; thumb: Stored | null; width: number | null; height: number | null }

async function put(data: Uint8Array, mime: string): Promise<Stored> {
  const storageKey = newKey('paylasim')
  await storage.put(storageKey, data)
  return { storageKey, mime, size: data.byteLength, sha256: sha256(data) }
}

/** Fotoğrafın büyük (1600) ve küçük (560) sürümü üretilir; asıl dosya ve içindeki konum bilgisi saklanmaz. */
export async function prepare(name: string, data: Uint8Array): Promise<Prepared> {
  const mime = videoType(data)
  if (mime) {
    if (data.byteLength > MAX_VIDEO_BYTES) throw new AppError('INVALID', 'Video 30 MB sınırını aşıyor. Uzun videoyu YouTube veya Vimeo bağlantısıyla paylaş.')
    return { kind: 'VIDEO', name, full: await put(dropLocation(data), mime), thumb: null, width: null, height: null }
  }
  const [full, thumb] = await Promise.all([toWebp(data, 1600), toWebp(data, 560)])
  return { kind: 'IMAGE', name, full: await put(full.data, 'image/webp'), thumb: await put(thumb.data, 'image/webp'), width: full.width, height: full.height }
}

export const discard = (keys: string[]) => Promise.all(keys.map((k) => storage.remove(k).catch(() => undefined)))
export const keysOf = (items: Prepared[]) => items.flatMap((i) => [i.full.storageKey, ...(i.thumb ? [i.thumb.storageKey] : [])])
