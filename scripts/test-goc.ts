/** Test veritabanının şemasını günceller: npm run db:test */
import 'dotenv/config'
import { spawnSync } from 'node:child_process'

const url = process.env.TEST_DATABASE_URL
if (!url) throw new Error('TEST_DATABASE_URL eksik (.env).')
process.exit(spawnSync(process.execPath, ['node_modules/prisma/build/index.js', 'migrate', 'deploy'], { stdio: 'inherit', env: { ...process.env, DATABASE_URL: url, DIRECT_URL: '' } }).status ?? 1)
