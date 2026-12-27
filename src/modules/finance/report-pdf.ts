import { drawHeading as heading, drawTable as table, makePdf, numberPages, PDF_STYLE } from '@/server/pdf'
import { dayTime, dayYear, lira } from '@/ui/format'
import type { Budget, Line } from './budget'
import { BUDGET_LABEL } from './schema'

const { INK, SOFT, LEFT: L } = PDF_STYLE
const R = 549

export const renderBudget = (b: Budget, by: string) =>
  makePdf({ lang: 'tr-TR', bufferPages: true, info: { Title: `${b.event.name} maliyet raporu` } }, (doc) => {
    doc.font('baslik').fontSize(19).fillColor(INK).text('Etkinlik maliyet raporu', L, 48, { width: R - L })
    doc.font('metin').fontSize(11).fillColor(SOFT).text(b.event.name, { width: R - L }).text(`${dayTime(new Date())} itibarıyla, ${by} tarafından alındı.`)
    const y = doc.y + 14
    const cards: [string, string][] = [['Gerçekleşen gelir', lira(b.income.actual)], ['Gerçekleşen gider', lira(b.expense.actual)], ['Fark', lira(b.net.actual)], ['Katılımcı başına gider', b.perPerson === null ? 'Katılımcı yok' : lira(b.perPerson)]]
    cards.forEach(([label, value], i) => {
      const x = L + i * 127
      doc.roundedRect(x, y, 121, 50, 9).fill('#fbf6ee')
      doc.font('metin').fontSize(8.5).fillColor(SOFT).text(label, x + 9, y + 10, { width: 105 })
      doc.font('kalin').fontSize(12).fillColor(INK).text(value, x + 9, y + 25, { width: 105, lineBreak: false })
    })
    doc.y = y + 56
    const cols = [{ label: 'Kategori', width: 203 }, { label: 'Planlanan', width: 100, right: true }, { label: 'Gerçekleşen', width: 100, right: true }, { label: 'Fark', width: 100, right: true }]
    const row = (name: string, l: { planned: number; actual: number }, bold = false) => ({ bold, cells: [name, lira(l.planned), lira(l.actual), lira(l.actual - l.planned)] })
    for (const kind of ['INCOME', 'EXPENSE'] as const) {
      heading(doc, kind === 'INCOME' ? 'Gelirler' : 'Giderler')
      table(doc, cols, [...b.lines.filter((l: Line) => l.kind === kind).map((l) => row(l.name, l)), row('Toplam', kind === 'INCOME' ? b.income : b.expense, true)])
    }
    const notes = [
      b.unpaid ? `Onaylanan eğitmen ücretlerinin ${lira(b.unpaid)} tutarındaki kısmı henüz ödenmedi.` : '',
      b.inKind ? `Ayni desteklerin tahminî değeri ${lira(b.inKind)}; gelir toplamına katılmadı.` : '',
      b.missingRates ? `${b.missingRates} eğitim görevinde ücret girilmediği için plan eksik görünüyor.` : '',
    ].filter(Boolean)
    if (notes.length) { doc.y += 12; for (const n of notes) doc.font('metin').fontSize(9.5).fillColor(SOFT).text(n, L, doc.y, { width: R - L }) }
    if (b.entries.length) {
      heading(doc, 'Gelir ve gider kayıtları')
      table(doc, [{ label: 'Tarih', width: 95 }, { label: 'Tür', width: 48 }, { label: 'Kategori', width: 120 }, { label: 'Açıklama', width: 145 }, { label: 'Tutar', width: 95, right: true }], b.entries.map((e) => ({ cells: [dayYear(e.occurredAt), BUDGET_LABEL[e.category.kind], e.category.name, e.description, lira(e.amountKurus)] })))
    }
    numberPages(doc)
  })
