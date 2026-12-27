import jsQR from 'jsqr'
import { expect, test } from '@playwright/test'
import { as } from './yardimci'

test('her rol yalnızca kendi menüsünü görür, yetkisiz sayfa açılmaz', async ({ browser }) => {
  const menu = { yonetici: ['Kullanıcılar', 'Fakülteler', 'Denetim kaydı'], juri: ['Jüri'], aday: ['Başvurum'] }
  for (const [account, items] of Object.entries(menu)) {
    const page = await as(browser, account)
    for (const name of items) await expect(page.getByRole('link', { name: new RegExp(`^${name}`) }).first(), `${account}: ${name}`).toBeVisible()
    if (account !== 'yonetici') {
      await expect(page.getByRole('link', { name: 'Kullanıcılar' })).toHaveCount(0)
      // Sayfa akışla gönderildiği için durum kodu değil, içeriğin gelmediği denetlenir.
      await page.goto('/panel/kullanicilar')
      await expect(page.getByRole('heading', { name: 'Burada bir şey yeşermemiş' }), account).toBeVisible()
    }
    await page.context().close()
  }
})

test('QR yoklama: ekrandaki kod okunur, ikinci kez ve uydurma kodla yazılmaz', async ({ browser }) => {
  const [teacher, student] = await Promise.all([as(browser, 'organizator'), as(browser, 'katilimci')])
  await teacher.goto('/panel/egitim')
  await teacher.getByRole('link', { name: /Mini Game Jam/ }).first().click()
  await teacher.getByRole('link', { name: /Git ile takım çalışması/ }).first().click()
  await teacher.waitForURL(/\/egitim\/[^/]+\/[^/]+$/)
  await teacher.goto(`${teacher.url()}/yoklama`)
  await teacher.getByRole('button', { name: 'QR yoklamayı aç' }).click()
  const svg = teacher.getByRole('img', { name: 'Yoklama kodu' })
  await expect(svg).toBeVisible()

  // Telefon kamerasının göreceği görüntü gerçekten çözülür.
  const read = async () => {
    const [box, path] = await Promise.all([svg.getAttribute('viewBox'), svg.locator('path').getAttribute('d')])
    const size = Number(box!.split(' ')[2]), scale = 6, width = size * scale
    const pixels = new Uint8ClampedArray(width * width * 4).fill(255)
    for (const m of path!.matchAll(/M(\d+) (\d+)h1/g)) for (let y = 0; y < scale; y++) for (let x = 0; x < scale; x++) pixels.fill(0, ((+m[2]! * scale + y) * width + +m[1]! * scale + x) * 4, ((+m[2]! * scale + y) * width + +m[1]! * scale + x) * 4 + 3)
    return jsQR(pixels, width, width)!.data
  }
  await student.goto((await read()).replace(/kod=.*/, 'kod=uydurma-kod-uydurma-ko'))
  await student.getByRole('button', { name: 'Buradayım' }).click()
  await expect(student.locator('.notice.bad')).toContainText('süresi doldu')
  await student.goto(await read())
  await student.getByRole('button', { name: 'Buradayım' }).click()
  await expect(student.locator('.notice.ok')).toBeVisible()
  await student.goto(await read())
  await student.getByRole('button', { name: 'Buradayım' }).click()
  await expect(student.locator('.notice.bad')).toContainText('daha önce alınmış')
  await expect(teacher.getByText(/^\d+ \/ \d+ kişi burada/)).toBeVisible({ timeout: 10_000 })
})

test('jüri taslak kaydeder, onaylayınca kilitlenir; takım arkadaşı puanı göremez', async ({ browser }) => {
  const judge = await as(browser, 'juri')
  await judge.goto('/panel/juri')
  await judge.locator('section, article, .card').filter({ has: judge.getByRole('heading', { name: /Son Damla/ }) }).last().getByRole('link').first().click()
  // Listede henüz onaylanmamış ilk oyunu aç.
  await judge.locator('article').filter({ hasNotText: 'Onayladın' }).first().getByRole('heading').getByRole('link').click()
  await expect(judge.getByRole('heading', { name: 'Değerlendirmen' })).toBeVisible()
  const inputs = judge.locator('main input[name^="puan_"]')
  const eights = judge.getByRole('radio', { name: /: 8 puan$/ })
  expect(await eights.count()).toBeGreaterThan(2)
  for (const eight of await eights.all()) await eight.check({ force: true })
  await judge.getByLabel('Takıma yazılı geri bildirim').fill('Fikir çok net, tempo güzel.')
  await judge.getByRole('button', { name: 'Taslak olarak kaydet' }).click()
  await expect(judge.locator('main .tag', { hasText: 'Taslak' })).toBeVisible()
  for (const eight of await eights.all()) await expect(eight).toBeChecked()
  await judge.getByRole('button', { name: 'Onayla', exact: true }).click()
  await judge.getByRole('button', { name: 'Onayla ve kilitle' }).click()
  await expect(judge.getByText(/Onaylandı/).first()).toBeVisible()
  await expect(inputs).toHaveCount(0)
  const student = await as(browser, 'katilimci')
  await student.goto(new URL(judge.url()).pathname)
  await expect(student.getByRole('heading', { name: 'Burada bir şey yeşermemiş' })).toBeVisible()
})
