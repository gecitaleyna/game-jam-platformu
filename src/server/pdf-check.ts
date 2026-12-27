import { AppError } from './errors'
import { assertClean } from './scan'

export const MAX_TRANSCRIPT_BYTES = 10 * 1024 * 1024
const ACTIVE = /\/(JavaScript|JS|Launch|EmbeddedFile|RichMedia|XFA|OpenAction\s*<<[^>]*\/S\s*\/(JavaScript|Launch))\b/

/**
 * Uzantıya veya tarayıcının bildirdiği türe güvenmez, içeriğe bakar. Etkin içerik taşıyan PDF'leri
 * reddeder. Sıkıştırılmış nesnelerin içini açmaz; bu bir virüs taraması değildir.
 */
export function assertSafePdf(data: Uint8Array, max = MAX_TRANSCRIPT_BYTES) {
  if (data.byteLength === 0) throw new AppError('INVALID', 'Dosya boş.')
  if (data.byteLength > max) throw new AppError('INVALID', `Dosya ${max / 1024 / 1024} MB sınırını aşıyor.`)
  assertClean(data)
  const text = Buffer.from(data.buffer, data.byteOffset, data.byteLength).toString('latin1')
  if (!text.startsWith('%PDF-') || !text.slice(-2048).includes('%%EOF')) {
    throw new AppError('INVALID', 'Bu dosya geçerli bir PDF değil.')
  }
  // PDF adlarında #4A gibi kaçışlarla gizlenen anahtar sözcükler de yakalansın.
  const decoded = text.replace(/#([0-9a-f]{2})/gi, (_, h: string) => String.fromCharCode(parseInt(h, 16)))
  if (ACTIVE.test(decoded)) throw new AppError('INVALID', 'PDF çalıştırılabilir içerik barındırıyor. Betik içermeyen bir PDF yükle.')
}
