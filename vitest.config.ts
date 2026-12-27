import 'dotenv/config'
import path from 'node:path'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: { alias: { '@': path.resolve('src'), 'server-only': path.resolve('tests/empty.ts') } },
  test: {
    include: ['tests/**/*.test.ts'],
    // Testler asla geliştirme veritabanına ve dosyalarına dokunmaz.
    env: { DATABASE_URL: process.env.TEST_DATABASE_URL ?? '', STUDENT_EMAIL_DOMAINS: 'ogr.test.edu.tr', MAIL_TRANSPORT: 'log', STORAGE_DIR: 'storage/test', STORAGE_LIMIT_MB: '1000000' },
    testTimeout: 20_000,
    // Her işçi ayrı bir bağlantı havuzu açar. Daha fazlası hızlandırmıyor, yalnızca diski ve veritabanını zorluyor.
    maxWorkers: 4,
  },
})
