type Window = { count: number; ends: number }

/**
 * Ani istek yağmurunu veritabanına ulaşmadan keser. Sayaç bu sunucunun belleğindedir; sunucu çoğalırsa
 * her kopya kendi sayacını tutar. Asıl iş kuralı sınırları (giriş, yükleme, oy) PostgreSQL'deki ortak sayaçtadır.
 */
export function createBurstLimit(size = 20_000) {
  const windows = new Map<string, Window>()
  return (key: string, max: number, ms: number, now = Date.now()) => {
    let w = windows.get(key)
    if (!w || w.ends <= now) {
      // Rastgele anahtarlarla bellek doldurulamaz: en eski kayıtlar düşer.
      if (windows.size >= size) for (const old of windows.keys()) { windows.delete(old); if (windows.size < size * 0.9) break }
      windows.delete(key)
      windows.set(key, (w = { count: 0, ends: now + ms }))
    }
    return ++w.count <= max ? 0 : Math.max(1, Math.ceil((w.ends - now) / 1000))
  }
}
