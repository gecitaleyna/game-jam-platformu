import sharp from 'sharp'
import { sha256 } from './crypto'
import { AppError } from './errors'

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024

/**
 * Tür, kütüphaneye vermeden önce ilk baytlardan denetlenir. Aynı anda gelen iki bozuk SVG, libvips'i
 * (dolayısıyla bütün sunucuyu) çökertiyordu; tanınmayan dosya artık çözücüye hiç ulaşmaz.
 */
function isPhoto(d: Uint8Array) {
  const text = (from: number, to: number) => String.fromCharCode(...d.subarray(from, to))
  return (d[0] === 0xff && d[1] === 0xd8 && d[2] === 0xff) || text(0, 8) === '\x89PNG\r\n\x1a\n' || (text(0, 4) === 'RIFF' && text(8, 12) === 'WEBP')
}

/**
 * Görseli çözüp yeniden kodlar: konum gibi üst veriler silinir, görsel gibi görünen başka dosyalar elenir.
 * SVG kabul edilmez (betik taşıyabilir); piksel sınırı açılınca belleği dolduran dosyaları durdurur.
 */
export async function toWebp(data: Uint8Array, width: number) {
  if (data.byteLength > MAX_IMAGE_BYTES) throw new AppError('INVALID', 'Görsel 5 MB sınırını aşıyor.')
  if (!isPhoto(data)) throw new AppError('INVALID', 'JPG, PNG veya WebP türünde geçerli bir görsel seç.')
  try {
    const image = sharp(data, { limitInputPixels: 40_000_000, failOn: 'error' })
    const { format } = await image.metadata()
    if (!['jpeg', 'png', 'webp'].includes(format ?? '')) throw new Error('tür')
    const { data: buffer, info } = await image.rotate().resize({ width, withoutEnlargement: true }).webp({ quality: 82 }).toBuffer({ resolveWithObject: true })
    const output = new Uint8Array(buffer)
    return { data: output, sha256: sha256(output), width: info.width, height: info.height }
  } catch {
    throw new AppError('INVALID', 'JPG, PNG veya WebP türünde geçerli bir görsel seç.')
  }
}
