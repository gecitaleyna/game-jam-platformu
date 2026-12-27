'use client'

import { Seedling } from '@/ui/art'

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return <main id="icerik" className="empty" style={{ minHeight: '80vh', alignContent: 'center' }}><Seedling /><h1>Bir şeyler ters gitti</h1><p>Yazdıkların kaydedilmemiş olabilir. Yeniden denemek çoğu zaman yeterli olur.</p><button className="btn" onClick={reset}>Yeniden dene</button></main>
}
