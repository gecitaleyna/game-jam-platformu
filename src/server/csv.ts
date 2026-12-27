/** Excel'in Türkçe ayarı noktalı virgül bekler. = + - @ ile başlayan hücre formül sayılmasın diye ' eklenir; eksi sayılar formül değildir. */
const cell = (v: unknown) => {
  let s = v == null ? '' : String(v)
  if (/^[=+\-@\t\r]/.test(s) && !/^-\d+(,\d+)?$/.test(s)) s = `'${s}`
  return /[";\n\r]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s
}
export const toCsv = (rows: unknown[][]) => `\uFEFF${rows.map((r) => r.map(cell).join(';')).join('\r\n')}\r\n`
