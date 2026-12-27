/**
 * Uçtan uca ve yük testleri için sıfırdan kurulan ortam: bellekte duran PostgreSQL ve dosya deposu, demo verisi,
 * üretim derlemesi. Hiçbir geliştirme verisine dokunmaz; kapanınca iz bırakmaz. Önce "npm run build" gerekir.
 */
import { spawn, spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { pathToFileURL } from 'node:url'
import { Client } from 'pg'
import { startFakeStorage } from '../sahte-depo'

const BOX = 'game-jam-e2e'
export const stopBox = () => void spawnSync('docker', ['stop', '-t', '1', BOX], { stdio: 'ignore' })
const secret = () => randomBytes(24).toString('hex')

async function database() {
  // Sürekli entegrasyonda veritabanını iş akışı verir.
  if (process.env.E2E_DATABASE_URL) return process.env.E2E_DATABASE_URL
  stopBox()
  const password = secret()
  const run = spawnSync('docker', ['run', '-d', '--rm', '--name', BOX, '--tmpfs', '/var/lib/postgresql/data', '-e', 'POSTGRES_PASSWORD', '-p', '127.0.0.1::5432', 'postgres:17-alpine'], { env: { ...process.env, POSTGRES_PASSWORD: password } })
  if (run.status !== 0) throw new Error(`Docker açılamadı: ${run.stderr}`)
  const port = spawnSync('docker', ['port', BOX, '5432']).stdout.toString().trim().split(':').at(-1)
  const url = `postgresql://postgres:${password}@127.0.0.1:${port}/postgres`
  // PostgreSQL ilk açılışta kendini bir kez yeniden başlatır; art arda üç başarılı bağlantı beklenir.
  for (let i = 0, good = 0; good < 3; i++) {
    if (i > 160) throw new Error('Veritabanı açılmadı.')
    await new Promise((r) => setTimeout(r, 200))
    const client = new Client({ connectionString: url })
    client.on('error', () => undefined)
    good = await client.connect().then(() => client.end()).then(() => good + 1, () => 0)
  }
  return url
}

export async function start({ port = 3200, password = secret() } = {}) {
  const key = secret(), files = await startFakeStorage(key)
  const env: Record<string, string> = {
    DATABASE_URL: await database(), DIRECT_URL: '', DATABASE_CA: '', APP_URL: `http://localhost:${port}`, GAME_URL: `http://oyun.localhost:${port}`,
    STUDENT_EMAIL_DOMAINS: 'ogr.balikesir.edu.tr', MAIL_TRANSPORT: 'log', CRON_SECRET: secret(), DEMO_PASSWORD: password,
    SUPABASE_URL: files.url, SUPABASE_SECRET_KEY: key, STORAGE_BUCKET: 'ozel', STORAGE_LIMIT_MB: '900',
  }
  const node = (args: string[], quiet = true) => spawn(process.execPath, args, { env: { ...process.env, ...env }, stdio: ['ignore', quiet ? 'ignore' : 'inherit', 'inherit'] })
  const finish = (args: string[]) => new Promise<void>((ok, no) => node(args).on('exit', (code) => (code === 0 ? ok() : no(new Error(`${args[0]} başarısız: ${code}`)))))
  await finish(['node_modules/prisma/build/index.js', 'migrate', 'deploy'])
  await finish(['node_modules/tsx/dist/cli.mjs', 'prisma/seed.ts'])
  const server = node(['node_modules/next/dist/bin/next', 'start', '-p', String(port)])
  for (let i = 0; ; i++) {
    if (i > 100) throw new Error('Sunucu açılmadı. Önce "npm run build" çalıştır.')
    if (await fetch(`${env.APP_URL}/giris`).then((r) => r.ok, () => false)) break
    await new Promise((r) => setTimeout(r, 200))
  }
  return { env, url: env.APP_URL!, stop: async () => { server.kill(); if (!process.env.E2E_DATABASE_URL) stopBox(); await files.stop() } }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const started = Date.now()
  const { stop } = await start({ password: process.env.E2E_PAROLA })
  console.log(`Test ortamı hazır (${((Date.now() - started) / 1000).toFixed(1)} sn)`)
  for (const s of ['SIGINT', 'SIGTERM'] as const) process.on(s, () => void stop().then(() => process.exit(0)))
}
