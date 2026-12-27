import { gameHeaders, readAsset } from '@/modules/game/play'
import { respond } from '@/server/http'

/** Yalnızca GAME_URL adresinden ulaşılır (proxy.ts). */
export const GET = (_request: Request, { params }: { params: Promise<{ bilet: string; yol: string[] }> }) =>
  respond(async () => {
    const { bilet, yol } = await params
    const { data, type, encoding } = await readAsset(bilet, yol.map(decodeURIComponent).join('/'))
    return new Response(data, { headers: { ...gameHeaders(), 'Content-Type': type, ...(encoding && { 'Content-Encoding': encoding }) } })
  })
