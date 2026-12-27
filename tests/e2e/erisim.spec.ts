import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { as } from './yardimci'

const OPEN = ['/', '/etkinlikler', '/etkinlik/game-jam-3-2026', '/etkinlik/game-jam-2-2025', '/etkinlik/game-jam-2-2025/oyunlar', '/giris', '/kayit', '/kvkk']
const PANEL: Record<string, string[]> = {
  organizator: ['/panel', '/panel/basvurular', '/panel/secim', '/panel/etkinlikler', '/panel/istatistik', '/panel/jam', '/panel/egitim', '/panel/duyurular'],
  yonetici: ['/panel/kullanicilar', '/panel/fakulteler', '/panel/denetim'],
  aday: ['/panel/basvurum', '/panel/bildirimler', '/panel/profil'],
}
/** WCAG 2.1 A ve AA: kontrast, etiket, başlık sırası, klavye odağı. */
const audit = async (page: import('@playwright/test').Page, path: string) => {
  await page.goto(path)
  // Yanlış yazılmış adres, bulunamadı sayfasını denetleyip geçmesin.
  await expect(page.getByRole('heading', { name: 'Burada bir şey yeşermemiş' })).toHaveCount(0)
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  return violations.map((v) => `${path}: ${v.id} (${v.nodes.length}) ${v.nodes[0]!.target.join(' ')}`)
}
for (const colorScheme of ['light', 'dark'] as const) {
  test(`erişilebilirlik, herkese açık sayfalar, ${colorScheme}`, async ({ browser }) => {
    const page = await (await browser.newContext({ colorScheme })).newPage()
    const found: string[] = []
    for (const path of OPEN) found.push(...await audit(page, path))
    expect(found).toEqual([])
  })
  for (const [account, paths] of Object.entries(PANEL)) test(`erişilebilirlik, ${account} paneli, ${colorScheme}`, async ({ browser }) => {
    const page = await as(browser, account)
    await page.emulateMedia({ colorScheme })
    const found: string[] = []
    for (const path of paths) found.push(...await audit(page, path))
    expect(found).toEqual([])
  })
}
