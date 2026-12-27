/** Sunucusuz ortamda bir istek 4,5 MB'ı aşamaz; daha büyüğü parça parça gider (src/server/upload.ts). */
const PART = 3.5 * 1024 * 1024

type Reply = { ok: boolean; message?: string; data: unknown }

/** fetch yükleme ilerlemesi vermediği için XMLHttpRequest kullanılır. */
const post = (url: string, body: FormData | Blob, onLoaded: (bytes: number) => void) =>
  new Promise<Reply>((resolve) => {
    const request = new XMLHttpRequest()
    request.open('POST', url)
    request.upload.onprogress = (e) => onLoaded(e.loaded)
    request.onerror = () => resolve({ ok: false, message: 'Yüklenemedi. Bağlantını kontrol edip yeniden dene.', data: null })
    request.onload = () => {
      let data: unknown = null
      try { data = JSON.parse(request.responseText) } catch { /* yanıt JSON değil */ }
      const ok = request.status === 200
      resolve({ ok, data, message: (data as { message?: string } | null)?.message ?? (ok ? undefined : 'Yüklenemedi. Yeniden dene.') })
    }
    request.send(body)
  })

/** Formu gönderir. İlerleme 0 ile 1 arasındadır; 1 olduğunda sunucu dosyayı denetliyordur. */
export async function send(url: string, data: FormData, onProgress: (ratio: number) => void = () => {}): Promise<Reply> {
  const files = data.getAll('dosya').filter((f): f is File => f instanceof File)
  const total = files.reduce((n, f) => n + f.size, 0) || 1
  if (total <= PART) return post(url, data, (n) => onProgress(Math.min(1, n / total)))
  data.delete('dosya')
  const list = files.map((file) => ({ file, id: crypto.randomUUID(), parts: Math.ceil(file.size / PART) }))
  let done = 0
  for (const { file, id, parts } of list) {
    for (let i = 0; i < parts; i++) {
      const piece = file.slice(i * PART, (i + 1) * PART)
      const where = `/api/parca?yukleme=${id}&sira=${i}`
      const reply = await post(where, piece, (n) => onProgress((done + n) / total * 0.99))
      if (!reply.ok) return reply
      done += piece.size
    }
  }
  data.set('parcalar', JSON.stringify(list.map(({ file, id, parts }) => ({ id, parts, name: file.name.slice(-255), size: file.size }))))
  onProgress(1)
  return post(url, data, () => {})
}
