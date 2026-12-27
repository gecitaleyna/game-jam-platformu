import Link from 'next/link'
import { Seedling } from '@/ui/art'

export default function NotFound() {
  return <main id="icerik" className="empty" style={{ minHeight: '80vh', alignContent: 'center' }}><Seedling /><h1>Burada bir şey yeşermemiş</h1><p>Sayfa yok ya da görme yetkin bulunmuyor.</p><Link className="btn" href="/">Ana sayfaya dön</Link></main>
}
