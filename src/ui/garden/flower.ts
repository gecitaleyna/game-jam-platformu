export const KIND_LABEL = ['yuvarlak', 'sivri', 'kalp biçimli'] as const

/** Aynı iki kavram her zaman aynı çiçeği üretir. */
export function flowerOf([a, b]: readonly [string, string]) {
  let h = 7
  for (const c of `${a}|${b}`.toLocaleLowerCase('tr')) h = (h * 31 + c.charCodeAt(0)) >>> 0
  const kind = h % 3
  return { kind, petals: 5 + ((h >>> 4) % (kind === 2 ? 3 : 6)) }
}
