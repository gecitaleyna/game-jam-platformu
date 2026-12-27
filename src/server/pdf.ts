import path from 'node:path'
import PDFDocument from 'pdfkit'

/** Yerleşik PDF yazı tiplerinde ğ, ş, ı, İ yoktur; bu yüzden siteninkiler dosyaya gömülür. */
const font = (name: string) => path.join(process.cwd(), 'assets/fonts', name)

export type Pdf = PDFKit.PDFDocument
export async function makePdf(options: PDFKit.PDFDocumentOptions, draw: (doc: Pdf) => void) {
  const doc = new PDFDocument({ size: 'A4', margin: 0, ...options, font: font('Figtree_400Regular.ttf') })
  doc.registerFont('metin', font('Figtree_400Regular.ttf'))
  doc.registerFont('kalin', font('Figtree_700Bold.ttf'))
  doc.registerFont('baslik', font('Unbounded_800ExtraBold.ttf'))
  const chunks: Buffer[] = []
  const done = new Promise<Buffer>((resolve, reject) => { doc.on('data', (c: Buffer) => chunks.push(c)); doc.on('end', () => resolve(Buffer.concat(chunks))); doc.on('error', reject) })
  draw(doc)
  doc.end()
  return new Uint8Array(await done)
}

/** Yazıyı verilen kutuya sığana kadar küçültür; uzun ad ya da metin hiçbir zaman taşmaz. */
export function fit(doc: Pdf, name: string, value: string, box: { width: number; height: number; max: number; min: number; lineGap?: number }) {
  let size = box.max
  doc.font(name)
  while (size > box.min && doc.fontSize(size).heightOfString(value, { width: box.width, lineGap: box.lineGap ?? 0 }) > box.height) size -= 0.5
  doc.fontSize(size)
  return size
}

export const PDF_STYLE = { INK: '#34101f', SOFT: '#7a5563', RULE: '#e6d8cc', LEFT: 46 }
const right = (doc: Pdf) => doc.page.width - PDF_STYLE.LEFT
const newPageIf = (doc: Pdf, height: number) => { if (doc.y + height > doc.page.height - 52) { doc.addPage(); doc.y = 50 } }

/** Satır sayfaya sığmazsa yeni sayfa açılır ve başlık yinelenir; uzun yazı sarılır, kesilmez. */
export function drawTable(doc: Pdf, cols: { label: string; width: number; right?: boolean }[], rows: { cells: string[]; bold?: boolean }[]) {
  const { INK, SOFT, RULE, LEFT } = PDF_STYLE
  const height = (cells: string[], bold: boolean) => { doc.font(bold ? 'kalin' : 'metin').fontSize(9.5); return Math.max(...cells.map((c, i) => doc.heightOfString(c || ' ', { width: cols[i]!.width - 8 }))) + 9 }
  const line = (cells: string[], bold: boolean, color: string) => {
    const h = height(cells, bold)
    const y = doc.y
    let x = LEFT
    cells.forEach((c, i) => { doc.fillColor(color).text(c, x + (cols[i]!.right ? 8 : 0), y + 4, { width: cols[i]!.width - 8, align: cols[i]!.right ? 'right' : 'left' }); x += cols[i]!.width })
    doc.y = y + h
    doc.moveTo(LEFT, doc.y).lineTo(right(doc), doc.y).lineWidth(0.6).stroke(RULE)
  }
  const head = () => line(cols.map((c) => c.label), true, SOFT)
  head()
  for (const r of rows) {
    const page = doc.page
    newPageIf(doc, height(r.cells, !!r.bold))
    if (doc.page !== page) head()
    line(r.cells, !!r.bold, INK)
  }
}
export const drawHeading = (doc: Pdf, value: string) => {
  newPageIf(doc, 90)
  doc.font('baslik').fontSize(12).fillColor(PDF_STYLE.INK).text(value, PDF_STYLE.LEFT, doc.y + 20, { width: right(doc) - PDF_STYLE.LEFT })
  doc.y += 6
}
/** Belge bufferPages ile açılmış olmalıdır. */
export const numberPages = (doc: Pdf) => {
  const { count } = doc.bufferedPageRange()
  for (let i = 0; i < count; i++) { doc.switchToPage(i); doc.font('metin').fontSize(8.5).fillColor(PDF_STYLE.SOFT).text(`${i + 1} / ${count}`, PDF_STYLE.LEFT, doc.page.height - 30, { width: right(doc) - PDF_STYLE.LEFT, align: 'right', lineBreak: false }) }
}

export const pdfResponse = (data: Uint8Array<ArrayBuffer>, name: string, inline = false) =>
  new Response(data, { headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(name)}`, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' } })
