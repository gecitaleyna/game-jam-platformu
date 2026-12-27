import { z } from 'zod'
import { AppError } from './errors'
import { readForm } from './http'
import { storage } from './storage'

/**
 * Sunucusuz ortamda bir isteğin gövdesi 4,5 MB'ı aşamaz. Büyük dosyayı tarayıcı parçalara böler, her parça ayrı
 * istekle özel depoya geçici yazılır; asıl form gelince parçalar birleştirilir ve dosya normal denetimden geçer.
 */
export const PART_BYTES = 3.5 * 1024 * 1024
const MAX_PARTS = 24
const HOUR = 3_600_000
const mine = (userId: string) => `parca/${userId}`
const keyOf = (userId: string, id: string, index: number) => `${mine(userId)}-${id}-${index}`

export const partSchema = z.object({ yukleme: z.uuid(), sira: z.coerce.number().int().min(0).max(MAX_PARTS - 1) })

/** Anahtarda oturumdaki kişinin kimliği vardır; kimse başkasının parçasını yazamaz ya da kendi formuna ekleyemez. */
export async function putPart(userId: string, id: string, index: number, data: Uint8Array) {
  if (!data.byteLength || data.byteLength > PART_BYTES) throw new AppError('INVALID', 'Dosya parçası geçersiz.')
  const waiting = await storage.list(mine(userId))
  const old = waiting.filter((f) => +f.at < Date.now() - HOUR)
  await Promise.all(old.map((f) => storage.remove(f.key)))
  if (waiting.length - old.length >= MAX_PARTS) throw new AppError('RATE_LIMITED', 'Yarım kalan yüklemelerin var. Bir saat sonra yeniden dene.')
  await storage.put(keyOf(userId, id, index), data)
}

/** Formu gönderilmeyen yüklemelerin parçaları. Zamanlayıcı çağırır. */
export async function dropStaleParts(now = new Date()) {
  const stale = (await storage.list('parca/')).filter((f) => +f.at < +now - 24 * HOUR)
  await Promise.all(stale.map((f) => storage.remove(f.key)))
  return stale.length
}

const manifest = z.array(z.object({ id: z.uuid(), name: z.string().min(1).max(255), size: z.number().int().positive(), parts: z.number().int().min(1).max(MAX_PARTS) })).min(1).max(12)

/** Formu okur; "parcalar" alanı varsa parçaları birleştirip "dosya" alanına koyar. Boyut her iki yolda da belleğe almadan denetlenir. */
export async function readUpload(request: Request, userId: string, max: number, tooBig: string) {
  const length = Number(request.headers.get('content-length'))
  if (!length || length > max + 20_000) throw new AppError('INVALID', tooBig)
  const form = await readForm(request)
  const raw = form.get('parcalar')
  if (typeof raw !== 'string') return form
  const list = manifest.safeParse(((): unknown => { try { return JSON.parse(raw) } catch { return null } })())
  if (!list.success || list.data.reduce((n, f) => n + f.parts, 0) > MAX_PARTS) throw new AppError('INVALID', 'Yüklenen dosya okunamadı. Yeniden dene.')
  if (list.data.reduce((n, f) => n + f.size, 0) > max) throw new AppError('INVALID', tooBig)
  form.delete('parcalar')
  for (const f of list.data) {
    const keys = Array.from({ length: f.parts }, (_, i) => keyOf(userId, f.id, i))
    const parts = await Promise.all(keys.map((k) => storage.get(k))).catch((e) => { if (e instanceof AppError) throw e; throw new AppError('INVALID', 'Dosyanın bir parçası ulaşmadı. Yeniden yükle.') })
    await Promise.all(keys.map((k) => storage.remove(k).catch(() => undefined)))
    const file = new File(parts, f.name)
    if (file.size !== f.size) throw new AppError('INVALID', 'Dosyanın bir parçası ulaşmadı. Yeniden yükle.')
    form.append('dosya', file)
  }
  return form
}

/** Büyük yanıt akış olarak gider; sunucusuz ortamda tek seferde gönderilen yanıt da 4,5 MB ile sınırlıdır. */
export function fileBody(data: Uint8Array<ArrayBuffer>): BodyInit {
  if (data.byteLength < 4 * 1024 * 1024) return data
  let at = 0
  return new ReadableStream<Uint8Array>({ pull(c) { if (at >= data.byteLength) return c.close(); c.enqueue(data.subarray(at, (at += 256 * 1024))) } })
}
