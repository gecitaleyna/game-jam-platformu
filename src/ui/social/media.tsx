import { videoEmbed } from '@/modules/game/schema'

export type Media = { id: string; kind: 'IMAGE' | 'VIDEO'; fileId: string; thumbId: string | null; width: number | null; height: number | null; file: { mime: string } }
const src = (id: string) => `/api/paylasim/${id}`

export const Photo = ({ m, alt, sizes }: { m: Media; alt: string; sizes: string }) => (
  <img src={src(m.thumbId!)} srcSet={`${src(m.thumbId!)} ${Math.min(560, m.width!)}w, ${src(m.fileId)} ${m.width}w`} sizes={sizes} width={m.width!} height={m.height!} alt={alt} loading="lazy" decoding="async" />
)
const Play = () => <span className="playmark" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z" /></svg></span>

/** Kartın kapağı: ilk fotoğraf, yoksa videonun ilk karesi. */
export function Cover({ media, videoUrl, alt }: { media: Media[]; videoUrl: string | null; alt: string }) {
  const image = media.find((m) => m.kind === 'IMAGE')
  const video = media.find((m) => m.kind === 'VIDEO')
  return (
    <span className="cover">
      {image ? <Photo m={image} alt={alt} sizes="(max-width: 760px) 100vw, 380px" /> : video ? <video src={`${src(video.fileId)}#t=0.1`} preload="metadata" muted playsInline aria-label={alt} /> : <span className="blank">Video</span>}
      {(video || videoUrl) && <Play />}
      {media.length > 1 && <span className="tag count">{media.length} görsel</span>}
    </span>
  )
}

export const Gallery = ({ media, videoUrl, alt }: { media: Media[]; videoUrl: string | null; alt: string }) => (
  <div className={`gallery ${media.length > 1 ? 'many' : ''}`}>
    {media.map((m, i) => m.kind === 'IMAGE' ? <a key={m.id} href={src(m.fileId)} target="_blank" rel="noreferrer" aria-label={`${i + 1}. görseli tam boyda aç`}><Photo m={m} alt={media.length > 1 ? `${alt} (${i + 1})` : alt} sizes="(max-width: 900px) 100vw, 700px" /></a> : <video key={m.id} controls preload="metadata" playsInline><source src={src(m.fileId)} type={m.file.mime} /></video>)}
    {videoUrl && <iframe src={videoEmbed(videoUrl)!} title="Paylaşılan video" allow="fullscreen; picture-in-picture" loading="lazy" />}
  </div>
)
