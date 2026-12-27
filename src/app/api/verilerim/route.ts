import { exportMyData } from '@/modules/privacy/export'
import { respond } from '@/server/http'
import { requireUser } from '@/server/session'

export const GET = () =>
  respond(async () => {
    const user = await requireUser()
    return new Response(JSON.stringify(await exportMyData(user.id), null, 2), {
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Content-Disposition': 'attachment; filename="verilerim.json"', 'Cache-Control': 'private, no-store' },
    })
  })
