import { toCsv } from '@/server/csv'
import { drawHeading, drawTable, makePdf, numberPages, PDF_STYLE } from '@/server/pdf'
import { toXlsx, type SheetCell } from '@/server/xlsx'
import { dayTime } from '@/ui/format'
import { cellText, shortText } from '@/ui/report/cell'
import type { Cell, CellType, Part, Table } from './schema'

const STYLE: Record<CellType, SheetCell['style']> = { text: 'text', int: 'int', percent: 'percent', points: 'decimal', hours: 'decimal', money: 'money' }
/** Hesap tablosuna birim yazılmaz: sayı sayı olarak kalır, toplanabilir. */
const raw = (v: Cell, type: CellType) => (typeof v !== 'number' ? v : type === 'money' ? v / 100 : type === 'percent' ? Math.round(v * 10) / 1000 : type === 'hours' ? Math.round(v * 100) / 100 : v)
const body = (t: Table) => (t.total && t.rows.length ? [...t.rows, t.total] : t.rows)

export const partsToXlsx = (parts: Part[], about: string) =>
  toXlsx([
    { name: 'Özet', widths: [30, 34, 18, 40], rows: [[{ value: about, bold: true }], [], ...parts.flatMap((p) => p.tiles.filter((t) => t.value !== null).map((t): SheetCell[] => [{ value: p.title }, { value: t.label }, { value: raw(t.value, t.type), style: STYLE[t.type] }, { value: t.note ?? null }]))] },
    ...parts.flatMap((p) => p.tables).filter((t) => t.rows.length).map((t) => ({
      name: t.title, frozen: 1, widths: t.columns.map((c) => (c.type === 'text' ? 36 : 18)),
      rows: [t.columns.map((c): SheetCell => ({ value: c.label, bold: true })), ...body(t).map((r) => r.map((v, i): SheetCell => ({ value: raw(v, t.columns[i]!.type), style: STYLE[t.columns[i]!.type], bold: r === t.total })))],
    })),
  ])

export const partToCsv = (p: Part, about: string) => {
  const plain = (v: Cell, type: CellType) => { const x = raw(v, type); return typeof x === 'number' ? String(type === 'percent' ? v : x).replace('.', ',') : x }
  const unit = { money: ' (TL)', percent: ' (%)', hours: ' (saat)', text: '', int: '', points: '' }
  return toCsv([[about], ...p.tables.filter((t) => t.rows.length).flatMap((t) => [[], [t.title], t.columns.map((c) => c.label + unit[c.type]), ...body(t).map((r) => r.map((v, i) => plain(v, t.columns[i]!.type)))])])
}

export const partToPdf = (p: Part, about: string, by: string) => {
  // Çok sütunlu karşılaştırma yatay sayfaya basılır.
  const wide = p.tables.some((t) => t.columns.length > 7)
  return makePdf({ lang: 'tr-TR', bufferPages: true, layout: wide ? 'landscape' : 'portrait', info: { Title: `${p.title} raporu` } }, (doc) => {
    const { INK, SOFT, LEFT } = PDF_STYLE
    const width = doc.page.width - 2 * LEFT
    doc.font('baslik').fontSize(19).fillColor(INK).text(`${p.title} raporu`, LEFT, 48, { width })
    doc.font('metin').fontSize(11).fillColor(SOFT).text(about, { width }).text(`${dayTime(new Date())} itibarıyla, ${by} tarafından alındı.`, { width })
    if (p.tiles.length) {
      const y = doc.y + 14
      const w = (width - 8 * (p.tiles.length - 1)) / p.tiles.length
      p.tiles.forEach((t, i) => {
        const x = LEFT + i * (w + 8)
        doc.roundedRect(x, y, w, 54, 9).fill('#fbf6ee')
        doc.font('metin').fontSize(8).fillColor(SOFT).text(t.label, x + 8, y + 9, { width: w - 14 })
        doc.font('kalin').fontSize(12.5).fillColor(INK).text(shortText(t.value, t.type), x + 8, y + 32, { width: w - 14, lineBreak: false })
      })
      doc.y = y + 60
    }
    for (const t of p.tables.filter((x) => x.rows.length)) {
      drawHeading(doc, t.title)
      if (t.note) { doc.font('metin').fontSize(9).fillColor(SOFT).text(t.note, LEFT, doc.y, { width }); doc.y += 4 }
      const weight = t.columns.map((c, i) => (i === 0 ? (wide ? 2 : 2.4) : c.type === 'text' ? 1.6 : 1))
      const all = weight.reduce((a, b) => a + b, 0)
      drawTable(doc, t.columns.map((c, i) => ({ label: c.label, width: (width * weight[i]!) / all, right: c.type !== 'text' })), body(t).map((r) => ({ bold: r === t.total, cells: r.map((v, i) => cellText(v, t.columns[i]!.type)) })))
    }
    numberPages(doc)
  })
}
