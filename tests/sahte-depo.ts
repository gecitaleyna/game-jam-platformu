import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'

/** Supabase Storage'ın belgelenen davranışını taklit eden, yalnızca bellekte duran sunucu. Gerçek hizmet canlıya alırken denenir. */
export async function startFakeStorage(secret: string, bucket = 'ozel') {
  const files = new Map<string, { data: Buffer; at: string }>()
  const state = { failures: 0, calls: 0 }
  const server = createServer((req, res) => {
    const parts: Buffer[] = []
    req.on('data', (d: Buffer) => parts.push(d)).on('end', () => {
      state.calls++
      const reply = (status: number, body: string | Buffer = '{}') => res.writeHead(status).end(body)
      if (state.failures > 0) { state.failures--; return reply(503) }
      if (req.headers.apikey !== secret || req.headers.authorization !== `Bearer ${secret}`) return reply(401)
      const path = req.url!.replace('/storage/v1/object/', ''), body = Buffer.concat(parts)
      if (path === `list/${bucket}`) {
        const q = JSON.parse(body.toString()) as { prefix: string; search: string }
        return reply(200, JSON.stringify([...files].filter(([k]) => k.startsWith(`${q.prefix}/`) && k.includes(q.search)).map(([k, f]) => ({ name: k.split('/')[1], created_at: f.at }))))
      }
      const key = path.replace('authenticated/', '').replace(`${bucket}/`, '')
      if (req.method === 'POST') { if (files.has(key)) return reply(400); files.set(key, { data: body, at: new Date().toISOString() }); return reply(200) }
      const found = files.get(key)
      if (!found) return reply(400)
      if (req.method === 'DELETE') { files.delete(key); return reply(200) }
      const range = /bytes=(\d+)-(\d+)/.exec(req.headers.range ?? '')
      return range ? reply(206, found.data.subarray(+range[1]!, +range[2]! + 1)) : reply(200, found.data)
    })
  }).listen(0, '127.0.0.1')
  await new Promise((r) => server.once('listening', r))
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, state, files, stop: () => new Promise((r) => { server.closeAllConnections(); server.close(r) }) }
}
