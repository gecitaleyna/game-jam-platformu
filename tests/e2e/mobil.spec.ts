import { expect, test } from '@playwright/test'
import { login } from './yardimci'

test('telefonda hiçbir sayfa yana taşmaz, düğmeler parmakla basılacak boydadır', async ({ page }) => {
  const problems: string[] = []
  const look = async (path: string) => {
    await page.goto(path)
    const { over, small } = await page.evaluate(() => ({
      over: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      small: [...document.querySelectorAll('main button, main .btn')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.height < 24 }).length,
    }))
    if (over > 0 || small) problems.push(`${path}: taşma ${over}, küçük düğme ${small}`)
  }
  for (const path of ['/', '/etkinlikler', '/etkinlik/game-jam-3-2026', '/etkinlik/game-jam-2-2025/oyunlar', '/giris', '/kayit']) await look(path)
  await login(page, 'katilimci@example.test')
  for (const path of ['/panel', '/panel/basvurum', '/panel/egitim', '/panel/jam', '/panel/belgeler', '/panel/paylasim']) await look(path)
  expect(problems).toEqual([])
})
