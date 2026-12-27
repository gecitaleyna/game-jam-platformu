import { z } from 'zod'

export const PARTS = { basvuru: 'Başvurular', egitim: 'Kamp ve eğitmenler', jam: 'Takımlar ve jüri', butce: 'Bütçe', yillar: 'Yıllar' } as const
export type PartId = keyof typeof PARTS

const blank = (v: unknown) => (v === '' ? undefined : v)
/** Adres çubuğundan gelen süzgeç; geçersiz değer hata yerine yok sayılır. */
export const reportFilterSchema = z.object({
  bolum: z.enum(Object.keys(PARTS) as [PartId, ...PartId[]]).catch('basvuru'),
  etkinlik: z.preprocess(blank, z.uuid().optional()).catch(undefined),
  yil: z.preprocess(blank, z.coerce.number().int().min(2000).max(2100).optional()).catch(undefined),
  alan: z.preprocess(blank, z.enum(['PROGRAMMER', 'DESIGNER']).optional()).catch(undefined),
  fakulte: z.preprocess(blank, z.uuid().optional()).catch(undefined),
})
export type ReportFilter = z.infer<typeof reportFilterSchema>

/** Ekran, grafik, Excel, CSV ve PDF aynı tabloyu okur; bu yüzden birbirinden farklı sayı gösteremezler. */
export type CellType = 'text' | 'int' | 'percent' | 'points' | 'hours' | 'money'
export type Cell = string | number | null
export type Column = { label: string; type: CellType }
export type Chart = { kind: 'bars' | 'stack' | 'columns' | 'multiples'; series: number[]; max?: number }
export type Table = { id: string; title: string; note?: string; columns: Column[]; rows: Cell[][]; total?: Cell[]; chart?: Chart }
export type Tile = { label: string; value: number | null; type: CellType; note?: string }
export type Part = { id: PartId; title: string; tiles: Tile[]; tables: Table[] }
