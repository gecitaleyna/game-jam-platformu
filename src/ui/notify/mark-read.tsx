'use client'

import { useEffect } from 'react'

/** Sayfa gerçekten açılınca çalışır; ön yükleme duyuruyu okunmuş saydırmaz. */
export function MarkRead({ ids, action }: { ids: string[]; action: (ids: string[]) => Promise<void> }) {
  const key = ids.join()
  useEffect(() => { if (key) void action(key.split(',')) }, [key, action])
  return null
}
