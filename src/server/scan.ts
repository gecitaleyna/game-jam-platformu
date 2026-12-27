import { unzipSync } from 'fflate'
import { AppError } from './errors'

const TEST_SIGNATURE = 'EICAR-STANDARD-ANTIVIRUS-TEST-FILE'
const PROGRAM = /\.(exe|dll|scr|com|msi|bat|cmd|ps1|vbs|vbe|jse|wsf|hta|lnk|jar|apk)$/i
const MACRO = /(^|\/)vbaProject\.bin$/i

/** Bilinen sınama imzasını taşıyan dosyayı geri çevirir. Bir virüs tarayıcının yerini tutmaz. */
export function assertClean(data: Uint8Array) {
  if (Buffer.from(data.buffer, data.byteOffset, data.byteLength).includes(TEST_SIGNATURE, 0, 'latin1')) throw new AppError('INVALID', 'Bu dosya zararlı içerik taşıyor.')
}

/** ZIP, DOCX ve PPTX açılmadan içindeki adlara bakılır: program ve makro taşıyan ders dosyası kabul edilmez. */
export function assertSafeArchive(data: Uint8Array) {
  const names: string[] = []
  try {
    unzipSync(data, { filter: (f) => { names.push(f.name); return false } })
  } catch {
    throw new AppError('INVALID', 'Dosya açılamadı. Yeniden kaydedip dene.')
  }
  if (names.length > 5000) throw new AppError('INVALID', 'Pakette çok fazla dosya var.')
  if (names.some((n) => MACRO.test(n))) throw new AppError('INVALID', 'Makro içeren belge yüklenemez. Makrosuz kaydedip dene.')
  if (names.some((n) => PROGRAM.test(n))) throw new AppError('INVALID', 'Paketin içinde çalıştırılabilir dosya var. Çıkarıp yeniden dene.')
}
