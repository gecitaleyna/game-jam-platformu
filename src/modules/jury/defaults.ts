import type { AwardKind, TieRule } from '@/generated/prisma/enums'

export const DEFAULT_JURY: { label: string; help: string | null; weight: number; min: number; max: number; position: number }[] = [['Oynanış', 30], ['Temaya uygunluk', 25], ['Görsel ve ses', 20], ['Teknik uygulama', 15], ['Özgünlük', 10]].map(([label, weight], position) => ({ label: label as string, weight: weight as number, help: null, min: 1, max: 10, position }))
export const DEFAULT_AWARDS: { name: string; kind: AwardKind; place: number | null; position: number }[] = [
  { name: 'Birinci', kind: 'RANK', place: 1, position: 0 }, { name: 'İkinci', kind: 'RANK', place: 2, position: 1 }, { name: 'Üçüncü', kind: 'RANK', place: 3, position: 2 }, { name: 'Halkın favorisi', kind: 'PUBLIC', place: null, position: 3 },
]
export const TIE_LABEL: Record<TieRule, string> = {
  CRITERIA: 'Ağırlığı en yüksek ölçütte iyi olan öne geçer',
  VOTES: 'Halk oylamasında çok oy alan öne geçer',
  SHARED: 'Dereceyi paylaşırlar',
}
export const AWARD_LABEL: Record<AwardKind, string> = { RANK: 'Sıralama', CRITERION: 'Bir ölçütün en iyisi', PUBLIC: 'Halkın favorisi', MANUAL: 'Elle seçilen oyun' }
