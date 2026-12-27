/**
 * Veritabanını ve yüklenen dosyaları yedekler; yedeğin gerçekten geri yüklenebildiğini dener.
 *   npm run yedek                 storage/yedek/<tarih> klasörüne yedek alır ve hemen dener
 *   npm run yedek -- dene <yol>   var olan yedeği dener
 * Deneme, bellekte duran geçici bir PostgreSQL'de yapılır; hiçbir veritabanına yazmaz.
 * Kaynak .env içindeki DATABASE_URL'dir (yayında DIRECT_URL). pg_dump, compose'taki PostgreSQL kabından çalışır.
 */
import 'dotenv/config'
import { spawnSync } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, openSync, closeSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { Client } from 'pg'
import { db } from '../src/server/db'
import { storage } from '../src/server/storage'

const TOOL = 'game-jam-platform-db-1'
const source = new URL(process.env.DIRECT_URL || process.env.DATABASE_URL!)
const hash = (d: Uint8Array) => createHash('sha256').update(d).digest('hex')

function docker(args: string[], o: { stdin?: string; stdout?: string; env?: Record<string, string> } = {}) {
  const input = o.stdin ? openSync(o.stdin, 'r') : 'ignore', output = o.stdout ? openSync(o.stdout, 'w') : 'pipe'
  const r = spawnSync('docker', args, { stdio: [input, output, 'pipe'], env: { ...process.env, ...o.env } })
  for (const f of [input, output]) if (typeof f === 'number') closeSync(f)
  if (r.status !== 0) throw new Error(`docker ${args[0]} başarısız: ${r.stderr?.toString().slice(0, 600)}`)
  return r.stdout?.toString().trim() ?? ''
}

type Table = { rows: number; sum: string }
/** Her tablonun satır sayısı ve içeriğinin özeti; sıra önemsizdir. */
async function fingerprint(client: Pick<Client, 'query'>) {
  const names = (await client.query<{ name: string }>(`SELECT tablename AS name FROM pg_tables WHERE schemaname = 'public' ORDER BY 1`)).rows
  const out: Record<string, Table> = {}
  for (const { name } of names) {
    const { rows } = await client.query<{ rows: number; sum: string }>(`SELECT count(*)::int AS rows, coalesce(md5(string_agg(h, '' ORDER BY h)), '-') AS sum FROM (SELECT md5(t::text) AS h FROM "${name}" t) x`)
    out[name] = rows[0]!
  }
  return out
}
type Report = { tarih: string; veritabani: { dosya: string; sha256: string; tablolar: Record<string, Table> }; dosyalar: Record<string, string> }

async function take() {
  const dir = path.join('storage', 'yedek', new Date().toISOString().slice(0, 19).replaceAll(':', '-'))
  mkdirSync(path.join(dir, 'dosyalar'), { recursive: true })
  const local = ['localhost', '127.0.0.1'].includes(source.hostname)
  const client = new Client({ connectionString: source.href, ...(process.env.DATABASE_CA && { ssl: { ca: process.env.DATABASE_CA.replaceAll('\\n', '\n') } }) })
  await client.connect()
  // Özet ile döküm aynı ana ait olsun diye ikisi de aynı anlık görüntüyü okur.
  await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY')
  const { rows: [snapshot] } = await client.query<{ id: string }>('SELECT pg_export_snapshot() AS id')
  const tables = await fingerprint(client)
  const dump = path.join(dir, 'veritabani.dump')
  docker(['exec', '-e', 'PGPASSWORD', '-e', 'PGSSLMODE', TOOL, 'pg_dump', '-Fc', '--schema=public', '--no-owner', '--no-privileges', `--snapshot=${snapshot!.id}`,
    '-h', local ? 'localhost' : source.hostname, '-p', local ? '5432' : source.port || '5432', '-U', decodeURIComponent(source.username), source.pathname.slice(1)],
  { stdout: dump, env: { PGPASSWORD: decodeURIComponent(source.password), PGSSLMODE: local ? 'prefer' : 'require' } })
  await client.query('COMMIT'); await client.end()

  const known = [...(await db.storedFile.findMany({ select: { storageKey: true, sha256: true } })), ...(await db.gameAsset.findMany({ select: { storageKey: true } })).map((a) => ({ ...a, sha256: null }))]
  const files: Record<string, string> = {}, missing: string[] = []
  for (let i = 0; i < known.length; i += 16) await Promise.all(known.slice(i, i + 16).map(async (f) => {
    const data = await storage.get(f.storageKey).catch(() => null)
    if (!data || (f.sha256 && f.sha256.length === 64 && hash(data) !== f.sha256)) return missing.push(f.storageKey)
    files[f.storageKey] = hash(data)
    const to = path.join(dir, 'dosyalar', f.storageKey)
    mkdirSync(path.dirname(to), { recursive: true })
    writeFileSync(to, data)
  }))
  const report: Report = { tarih: new Date().toISOString(), veritabani: { dosya: 'veritabani.dump', sha256: hash(readFileSync(dump)), tablolar: tables }, dosyalar: files }
  writeFileSync(path.join(dir, 'icindekiler.json'), JSON.stringify(report, null, 1))
  console.log(`Yedek alındı: ${dir}\n${Object.keys(tables).length} tablo, ${Object.values(tables).reduce((n, t) => n + t.rows, 0)} satır, ${Object.keys(files).length} dosya${missing.length ? `, DEPODA BULUNAMAYAN YA DA BOZUK: ${missing.length} (${missing.slice(0, 3).join(', ')})` : ''}`)
  return dir
}

async function tryRestore(dir: string) {
  const report = JSON.parse(readFileSync(path.join(dir, 'icindekiler.json'), 'utf8')) as Report
  const dump = path.join(dir, report.veritabani.dosya)
  if (hash(readFileSync(dump)) !== report.veritabani.sha256) throw new Error('Döküm dosyası bozulmuş.')
  const bad = Object.entries(report.dosyalar).filter(([k, h]) => { const f = path.join(dir, 'dosyalar', k); return !existsSync(f) || hash(readFileSync(f)) !== h })
  const started = Date.now(), password = randomBytes(12).toString('hex')
  const box = docker(['run', '-d', '--rm', '--tmpfs', '/var/lib/postgresql/data', '-e', 'POSTGRES_PASSWORD', '-p', '127.0.0.1::5432', 'postgres:17-alpine'], { env: { POSTGRES_PASSWORD: password } })
  try {
    const port = docker(['port', box, '5432']).split(':').at(-1)!
    const connect = async () => { const c = new Client({ host: '127.0.0.1', port: Number(port), user: 'postgres', password, database: 'postgres' }); c.on('error', () => undefined); await c.connect(); return c }
    // PostgreSQL ilk açılışta kendini bir kez yeniden başlatır; iki başarılı bağlantı beklenir.
    let client: Client | null = null
    for (let i = 0, good = 0; i < 120 && good < 3; i++) { await new Promise((r) => setTimeout(r, 250)); try { await client?.end(); client = await connect(); good++ } catch { client = null; good = 0 } }
    if (!client) throw new Error('Geçici veritabanı açılmadı.')
    await client.query('DROP SCHEMA public')
    docker(['exec', '-i', box, 'pg_restore', '-U', 'postgres', '-d', 'postgres', '--no-owner', '--exit-on-error'], { stdin: dump })
    const now = await fingerprint(client)
    const different = Object.keys({ ...now, ...report.veritabani.tablolar }).filter((t) => now[t]?.rows !== report.veritabani.tablolar[t]?.rows || now[t]?.sum !== report.veritabani.tablolar[t]?.sum)
    // Kısıt ve tetikleyiciler de geri gelmeli: denetim kaydı yine silinemez olmalı.
    const guarded = Object.values(now).length > 0 && await client.query('DELETE FROM "AuditLog"').then(() => false, () => true)
    await client.end()
    console.log(`Geri yükleme denendi (${((Date.now() - started) / 1000).toFixed(1)} sn): ${Object.keys(now).length - different.length}/${Object.keys(report.veritabani.tablolar).length} tablo birebir aynı, ${Object.keys(report.dosyalar).length - bad.length}/${Object.keys(report.dosyalar).length} dosya sağlam, veritabanı korumaları ${guarded ? 'yerinde' : 'EKSİK'}`)
    if (different.length) console.log('Farklı tablolar:', different.join(', '))
    return !different.length && !bad.length && guarded
  } finally { docker(['stop', '-t', '1', box]) }
}

const [mode, given] = process.argv.slice(2)
const ok = await tryRestore(mode === 'dene' && given ? given : await take())
await db.$disconnect()
process.exit(ok ? 0 : 1)
