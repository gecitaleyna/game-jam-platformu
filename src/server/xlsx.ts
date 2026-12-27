import { strToU8, zipSync } from 'fflate'

/** Tek satırlık ek paket yerine en küçük geçerli Excel dosyası. Metinler metin hücresidir; "=" ile başlasa da formül çalışmaz. */
export type SheetCell = { value: string | number | null; style?: 'text' | 'int' | 'decimal' | 'percent' | 'money'; bold?: boolean }
export type Sheet = { name: string; widths: number[]; rows: SheetCell[][]; frozen?: number }

const STYLES = ['text', 'int', 'decimal', 'percent', 'money'] as const
const FORMATS = [0, 3, 164, 165, 166] // sırasıyla genel, #,##0 ve aşağıdaki özel biçimler
// XML 1.0'da yasak olan denetim karakterleri dosyayı açılmaz yapar.
const esc = (s: string) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
const letter = (i: number): string => (i >= 26 ? letter(Math.floor(i / 26) - 1) : '') + String.fromCharCode(65 + (i % 26))
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const PKG = 'http://schemas.openxmlformats.org/package/2006'

/** Excel sayfa adında 31 karakter sınırı ve yasak işaretler vardır; aynı ad iki kez kullanılamaz. */
function sheetNames(sheets: Sheet[]) {
  const used = new Set<string>()
  return sheets.map(({ name }) => {
    const base = name.replace(/[[\]:*?/\\']/g, ' ').trim().slice(0, 31) || 'Sayfa'
    let out = base
    for (let i = 2; used.has(out.toLocaleLowerCase('tr')); i++) out = `${base.slice(0, 27)} (${i})`
    used.add(out.toLocaleLowerCase('tr'))
    return out
  })
}

const sheetXml = (s: Sheet) => `${HEAD}<worksheet xmlns="${MAIN}"><sheetViews><sheetView workbookViewId="0">${s.frozen ? `<pane ySplit="${s.frozen}" topLeftCell="A${s.frozen + 1}" activePane="bottomLeft" state="frozen"/>` : ''}</sheetView></sheetViews><cols>${s.widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${s.rows.map((row, r) => `<row r="${r + 1}">${row.map((c, i) => {
  if (c.value === null) return ''
  const at = `r="${letter(i)}${r + 1}" s="${STYLES.indexOf(c.style ?? 'text') + (c.bold ? STYLES.length : 0)}"`
  return typeof c.value === 'number' ? `<c ${at}><v>${c.value}</v></c>` : `<c ${at} t="inlineStr"><is><t xml:space="preserve">${esc(c.value)}</t></is></c>`
}).join('')}</row>`).join('')}</sheetData></worksheet>`

export function toXlsx(sheets: Sheet[]) {
  const names = sheetNames(sheets)
  const xf = (font: number) => FORMATS.map((n) => `<xf numFmtId="${n}" fontId="${font}" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/>`).join('')
  const files: Record<string, string> = {
    '[Content_Types].xml': `${HEAD}<Types xmlns="${PKG}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`,
    '_rels/.rels': `${HEAD}<Relationships xmlns="${PKG}/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `${HEAD}<workbook xmlns="${MAIN}" xmlns:r="${REL}"><sheets>${names.map((n, i) => `<sheet name="${esc(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `${HEAD}<Relationships xmlns="${PKG}/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${REL}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="${REL}/styles" Target="styles.xml"/></Relationships>`,
    'xl/styles.xml': `${HEAD}<styleSheet xmlns="${MAIN}"><numFmts count="3"><numFmt numFmtId="164" formatCode="#,##0.0"/><numFmt numFmtId="165" formatCode="0.0%"/><numFmt numFmtId="166" formatCode="#,##0.00&quot; TL&quot;"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${FORMATS.length * 2}">${xf(0)}${xf(1)}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`,
    ...Object.fromEntries(sheets.map((s, i) => [`xl/worksheets/sheet${i + 1}.xml`, sheetXml(s)])),
  }
  return zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)])), { level: 6 })
}
