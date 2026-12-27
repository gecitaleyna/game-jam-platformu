import sharp from 'sharp'
import { encode } from 'uqr'
import { db } from '@/server/db'
import { env } from '@/server/env'
import { fit, makePdf, type Pdf } from '@/server/pdf'
import { storage } from '@/server/storage'
import { dayYear } from '@/ui/format'
import type { Signer } from './defaults'

type Data = { number: string; personName: string; eventName: string; title: string; body: string; accent: string; signers: Signer[]; issuedAt: Date; revokedAt: Date | null; event: { logoId: string | null } }

const INK = '#34101f'
const SOFT = '#7a5563'
const PAPER = '#fbf6ee'
const LEAF = '#2f7d4f'
const W = 841.89
const H = 595.28

export const verifyUrl = (number: string) => `${env().APP_URL}/belge/${number}`

/** Açık bir vurgu rengi kâğıtta okunmaz; yazı ve çizgide kontrast 4,5'e ulaşana kadar koyulaştırılır. */
export function readable(hex: string) {
  let c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
  const light = (v: number[]) => v.map((x) => (x / 255 <= 0.03928 ? x / 255 / 12.92 : ((x / 255 + 0.055) / 1.055) ** 2.4)).reduce((n, x, i) => n + x * [0.2126, 0.7152, 0.0722][i]!, 0)
  while (0.973 / (light(c) + 0.05) < 4.5) c = c.map((x) => Math.floor(x * 0.94))
  return `#${c.map((x) => x.toString(16).padStart(2, '0')).join('')}`
}

function flower(doc: Pdf, x: number, y: number, r: number, color: string, petals = 8, core = '#ffd23f') {
  for (let i = 0; i < petals; i++) {
    doc.save().rotate((360 / petals) * i, { origin: [x, y] })
    doc.path(`M ${x} ${y} C ${x - r * 0.46} ${y - r * 0.42}, ${x - r * 0.36} ${y - r}, ${x} ${y - r} C ${x + r * 0.36} ${y - r}, ${x + r * 0.46} ${y - r * 0.42}, ${x} ${y} Z`).fillOpacity(0.92).fill(color)
    doc.restore()
  }
  doc.fillOpacity(1).circle(x, y, r * 0.27).fill(core).circle(x, y, r * 0.13).fill('#a3521c')
}
function leaf(doc: Pdf, x: number, y: number, len: number, angle: number, color = LEAF) {
  doc.save().rotate(angle, { origin: [x, y] })
  doc.path(`M ${x} ${y} C ${x + len * 0.3} ${y - len * 0.34}, ${x + len * 0.8} ${y - len * 0.26}, ${x + len} ${y} C ${x + len * 0.8} ${y + len * 0.2}, ${x + len * 0.3} ${y + len * 0.22}, ${x} ${y} Z`).fill(color)
  doc.moveTo(x, y).lineTo(x + len * 0.88, y).lineWidth(0.7).strokeOpacity(0.35).stroke('#ffffff').strokeOpacity(1)
  doc.restore()
}
/** Sol alttan yükselen dal; sağ üstteki, aynı çizimin yarım tur döndürülmüşüdür. */
function branch(doc: Pdf, accent: string) {
  doc.path('M -10 470 C 40 505, 62 540, 70 610').lineWidth(3).stroke(LEAF)
  doc.path('M 20 610 C 60 560, 130 548, 214 566').lineWidth(3).stroke(LEAF)
  leaf(doc, 22, 494, 46, -52); leaf(doc, 48, 524, 40, 176, '#4a9a63'); leaf(doc, 118, 553, 44, -48, '#4a9a63'); leaf(doc, 160, 557, 40, 34); leaf(doc, 212, 566, 34, -8)
  flower(doc, 74, 528, 40, accent, 9); flower(doc, 24, 452, 23, '#ff9340', 7); flower(doc, 138, 574, 21, '#8a7bff', 8); flower(doc, 28, 574, 24, '#ffb3cd', 8)
}

function qr(doc: Pdf, value: string, x: number, y: number, side: number) {
  const { data, size } = encode(value, { ecc: 'M', border: 0 })
  const step = side / size
  doc.roundedRect(x - 7, y - 7, side + 14, side + 14, 7).fill('#ffffff')
  for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) if (data[r]![c]) doc.rect(x + c * step, y + r * step, step + 0.06, step + 0.06)
  doc.fill(INK)
}

async function logoOf(id: string | null) {
  if (!id) return null
  const file = await db.storedFile.findUnique({ where: { id }, select: { storageKey: true } })
  // Logo okunamazsa belge yine üretilir.
  return file ? storage.get(file.storageKey).then((d) => sharp(d).resize(240, 240, { fit: 'inside' }).png().toBuffer()).catch(() => null) : null
}

export async function renderCertificate(c: Data) {
  const accent = readable(c.accent)
  const logo = await logoOf(c.event.logoId)
  return makePdf({ layout: 'landscape', lang: 'tr-TR', displayTitle: true, info: { Title: `${c.title}, ${c.personName}`, Author: c.eventName, Subject: c.number, CreationDate: c.issuedAt } }, (doc) => {
    doc.rect(0, 0, W, H).fill(PAPER)
    doc.roundedRect(22, 22, W - 44, H - 44, 20).lineWidth(1.4).stroke(accent)
    doc.save(); branch(doc, c.accent); doc.restore()
    doc.save().rotate(180, { origin: [W / 2, H / 2] }); branch(doc, c.accent); doc.restore()

    const width = 560
    const x = (W - width) / 2
    const center = { width, align: 'center' as const }
    const height = (font: string, size: number, value: string, w = width, lineGap = 0) => doc.font(font).fontSize(size).heightOfString(value, { width: w, lineGap })
    const eventSize = fit(doc, 'kalin', c.eventName, { width, height: 20, max: 14, min: 8 })
    const titleSize = fit(doc, 'baslik', c.title, { width, height: 50, max: 31, min: 15 })
    const personSize = fit(doc, 'baslik', c.personName, { width, height: 40, max: 27, min: 12 })
    const above = (logo ? 46 : 0) + 26 + height('baslik', titleSize, c.title) + 18 + 22 + height('baslik', personSize, c.personName) + 22
    const bodySize = fit(doc, 'metin', c.body, { width: 500, height: 372 - above, max: 14, min: 7.5, lineGap: 4 })
    // Kısa metinde içerik yukarıda toplanmasın diye boş kalan yer üste ve alta bölünür.
    let y = 58 + Math.max(0, (372 - above - height('metin', bodySize, c.body, 500, 4)) / 2)
    if (logo) { doc.image(logo, W / 2 - 26, y - 14, { fit: [52, 52], align: 'center', valign: 'center' }); y += 46 }
    doc.font('kalin').fontSize(eventSize).fillColor(SOFT).text(c.eventName, x, y, center)
    y += 26
    doc.font('baslik').fontSize(titleSize).fillColor(accent).text(c.title, x, y, center)
    y = doc.y + 18
    doc.font('metin').fontSize(12).fillColor(SOFT).text('Sayın', x, y, center)
    y += 22
    doc.font('baslik').fontSize(personSize).fillColor(INK).text(c.personName, x, y, center)
    y = doc.y + 8
    doc.moveTo(W / 2 - 90, y).lineTo(W / 2 + 90, y).lineWidth(1.2).strokeOpacity(0.5).stroke(accent).strokeOpacity(1)
    y += 14
    doc.font('metin').fontSize(bodySize).fillColor(INK).text(c.body, (W - 500) / 2, y, { width: 500, align: 'center', lineGap: 4 })

    const each = 132
    const left = W / 2 - (c.signers.length * each) / 2
    c.signers.forEach((s, i) => {
      const sx = left + i * each
      doc.moveTo(sx + 14, 442).lineTo(sx + each - 14, 442).lineWidth(0.8).stroke(SOFT)
      fit(doc, 'kalin', s.name, { width: each - 12, height: 30, max: 11, min: 7 })
      doc.fillColor(INK).text(s.name, sx + 6, 449, { width: each - 12, align: 'center' })
      const after = doc.y + 1
      fit(doc, 'metin', s.title, { width: each - 12, height: 24, max: 9.5, min: 6.5 })
      doc.fillColor(SOFT).text(s.title, sx + 6, after, { width: each - 12, align: 'center' })
    })

    const url = verifyUrl(c.number)
    qr(doc, url, W - 118, H - 134, 66)
    doc.font('kalin').fontSize(10).fillColor(INK).text(c.number, W - 330, H - 91, { width: 196, align: 'right' })
    doc.font('metin').fontSize(8.5).fillColor(SOFT)
    doc.text(`${dayYear(c.issuedAt)} tarihinde düzenlendi`, W - 330, H - 77, { width: 196, align: 'right' })
    doc.text('Doğrulamak için karekodu okut', W - 330, H - 65, { width: 196, align: 'right', link: url })

    if (c.revokedAt) {
      doc.save().rotate(-18, { origin: [W / 2, H / 2] })
      doc.font('baslik').fontSize(58).fillOpacity(0.24).fillColor('#c22f2f').text('İPTAL EDİLDİ', 0, H / 2 - 40, { width: W, align: 'center' })
      doc.restore()
    }
  })
}
