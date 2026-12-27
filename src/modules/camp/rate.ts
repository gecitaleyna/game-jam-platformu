import type { AttendanceStatus } from '@/generated/prisma/enums'

export type AttendanceRules = { attendanceThreshold: number; lateCredit: number; excusedIgnored: boolean }

/**
 * Devam oranı (0-100). Geç katılım lateCredit kadar sayılır; mazeretli oturum kurala göre
 * hesaptan düşer ya da devamsızlık sayılır. Sayılacak oturum yoksa oran da yoktur (null).
 */
export function attendanceRate(statuses: AttendanceStatus[], rules: AttendanceRules) {
  const counted = rules.excusedIgnored ? statuses.filter((s) => s !== 'EXCUSED') : statuses
  if (!counted.length) return null
  const earned = counted.reduce((n, s) => n + (s === 'PRESENT' ? 100 : s === 'LATE' ? rules.lateCredit : 0), 0)
  return Math.round((earned / counted.length) * 10) / 10
}
export const meetsRule = (rate: number | null, rules: AttendanceRules) => rate === null || rate >= rules.attendanceThreshold
