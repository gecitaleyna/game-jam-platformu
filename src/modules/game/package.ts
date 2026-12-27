import { unzipSync, type UnzipFileInfo } from 'fflate'
import { AppError } from '@/server/errors'
import { assertClean } from '@/server/scan'

const MB = 1024 * 1024
export const MAX_PACKAGE_BYTES = 50 * MB
export const LIMITS = { files: 1000, one: 60 * MB, total: 150 * MB }

const bad = (message: string) => new AppError('INVALID', message)
const JUNK = /(^|\/)(__MACOSX|\.git|\.DS_Store|Thumbs\.db|desktop\.ini)(\/|$)/i

/** Paket içindeki yol klasörün dışına çıkamaz (zip slip). */
function cleanPath(name: string) {
  if (name.length > 300 || /[\\\0:]/.test(name) || name.startsWith('/') || name.split('/').some((p) => p === '..' || p === '.')) throw bad('Paketin içinde geçersiz bir dosya yolu var.')
  return name
}

/**
 * ZIP'i denetler. Boyutlar açmadan önce paketin dizininden okunur; bildirilenden büyük çıkan dosya
 * kendi alanının dışına yazamadığı için küçük görünüp belleği dolduran paketler (zip bombası) işe yaramaz.
 * İçinde index.html varsa oynanabilir dosyaları da döndürür. Virüs taraması değildir.
 */
export function openPackage(data: Uint8Array): { playable: boolean; files: { path: string; data: Uint8Array }[] } {
  if (data.byteLength > MAX_PACKAGE_BYTES) throw bad('Oyun paketi 50 MB sınırını aşıyor.')
  if (!(data[0] === 0x50 && data[1] === 0x4b && data[2] === 3 && data[3] === 4)) throw bad('Oyunu ZIP dosyası olarak yükle.')
  assertClean(data)
  const names: string[] = []
  let total = 0
  const scan = (f: UnzipFileInfo) => {
    cleanPath(f.name)
    if (f.name.endsWith('/') || JUNK.test(f.name)) return false
    total += f.originalSize
    names.push(f.name)
    if (names.length > LIMITS.files) throw bad(`Pakette en fazla ${LIMITS.files} dosya olabilir.`)
    if (f.originalSize > LIMITS.one || total > LIMITS.total) throw bad('Paket açılınca 150 MB sınırını aşıyor.')
    return false
  }
  const read = (filter: (f: UnzipFileInfo) => boolean) => {
    try {
      return unzipSync(data, { filter })
    } catch (e) {
      if (e instanceof AppError) throw e
      throw bad('ZIP dosyası açılamadı. Yeniden paketleyip dene.')
    }
  }
  read(scan)
  if (!names.length) throw bad('Paket boş.')
  if (new Set(names).size !== names.length) throw bad('Pakette aynı adlı iki dosya var.')

  // index.html kökte ya da tek üst klasörün içinde olabilir.
  const top = names[0]!.split('/')[0]!
  const root = names.includes('index.html') ? '' : names.every((n) => n.startsWith(`${top}/`)) && names.includes(`${top}/index.html`) ? `${top}/` : null
  if (root === null) return { playable: false, files: [] }
  const keep = new Set(names)
  const out = read((f) => keep.has(f.name))
  for (const bytes of Object.values(out)) assertClean(bytes)
  return { playable: true, files: Object.entries(out).map(([path, bytes]) => ({ path: path.slice(root.length), data: bytes })) }
}

const TYPES: Record<string, string> = {
  html: 'text/html; charset=utf-8', htm: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', mjs: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', json: 'application/json', wasm: 'application/wasm',
  txt: 'text/plain; charset=utf-8', xml: 'application/xml', svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', ico: 'image/x-icon', avif: 'image/avif',
  mp3: 'audio/mpeg', ogg: 'audio/ogg', wav: 'audio/wav', m4a: 'audio/mp4', mp4: 'video/mp4', webm: 'video/webm', woff: 'font/woff', woff2: 'font/woff2', ttf: 'font/ttf', otf: 'font/otf', glb: 'model/gltf-binary', gltf: 'model/gltf+json',
}
/** Unity gibi motorlar dosyaları sıkıştırılmış (.br, .gz) koyar; tarayıcıya bunu başlıkla söylemek gerekir. */
export function typeOf(path: string): { type: string; encoding?: 'br' | 'gzip' } {
  const packed = /\.(br|gz)$/i.exec(path)
  const ext = (packed ? path.slice(0, packed.index) : path).split('.').pop()!.toLowerCase()
  return { type: TYPES[ext] ?? 'application/octet-stream', ...(packed && { encoding: packed[1]!.toLowerCase() === 'br' ? ('br' as const) : ('gzip' as const) }) }
}
