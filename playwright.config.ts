import { randomBytes } from 'node:crypto'
import { defineConfig, devices } from '@playwright/test'

const ci = !!process.env.CI
// Demo hesaplarının parolası her koşuda rastgele üretilir; işçi süreçler ortamdan alır.
process.env.E2E_PAROLA ??= randomBytes(18).toString('hex')
// Yerelde kurulu Edge kullanılır, ayrıca tarayıcı indirilmez.
// Ekran kartı olmayan ortamda 3B sahne işlemciyi kilitler; testte kapatılır ve sayfanın 3B'siz hâli de denenmiş olur.
const browser = { ...(ci ? {} : { channel: 'msedge' }), launchOptions: { args: ['--disable-3d-apis', '--disable-gpu'] } }

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 60_000,
  expect: { timeout: 15_000 },
  // Tek işçi: 8 GB bellekli bilgisayarda birden çok tarayıcı bellek yetmediği için çöküyor.
  workers: ci ? 2 : 1,
  retries: 0,
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }]],
  // Ortam önceden açılmışsa testten sonra da açık kalır.
  globalTeardown: process.env.E2E_ACIK ? undefined : './tests/e2e/kapat.ts',
  use: { baseURL: 'http://localhost:3200', locale: 'tr-TR', timezoneId: 'Europe/Istanbul', reducedMotion: 'reduce', screenshot: 'only-on-failure' },
  projects: [
    { name: 'masaustu', testIgnore: /mobil/, use: { ...devices['Desktop Edge'], ...browser } },
    { name: 'telefon', testMatch: /mobil/, use: { ...devices['Pixel 7'], ...browser } },
  ],
  webServer: { command: 'npx tsx tests/e2e/ortam.ts', url: 'http://localhost:3200/giris', timeout: 180_000, reuseExistingServer: !ci, env: { E2E_PAROLA: process.env.E2E_PAROLA }, gracefulShutdown: { signal: 'SIGTERM', timeout: 5000 } },
})
