import { expect, test } from '@playwright/test'
import { login, mailLink, newStudent, PDF } from './yardimci'

test('kayıt, e-posta doğrulama, başvuru, kilit ve bir kez düzeltme', async ({ page, browser }) => {
  const { no, email } = newStudent(), password = 'yeşil çaydanlık 47 bulut'
  await page.goto('/kayit')
  await page.getByLabel('Ad soyad').fill('Defne Uçtan')
  await page.getByLabel('Öğrenci e-postası').fill(email)
  await page.getByLabel('Parola', { exact: true }).fill(password)
  await page.getByLabel('Parola (tekrar)').fill(password)
  await page.getByRole('button', { name: 'Kayıt ol' }).click()
  await expect(page.locator('.notice.ok')).toBeVisible()

  const link = await mailLink(email, '/dogrula')
  await page.goto(link)
  await page.getByLabel('Parola').fill(password)
  await page.getByRole('button', { name: 'Hesabımı aç' }).click()
  await expect(page.locator('.notice.ok').or(page.getByRole('heading', { name: /Merhaba|Giriş|Genel/ })).first()).toBeVisible()
  if (!/panel/.test(page.url())) await login(page, email, password)

  // Eksik form gönderilemez, hatalı alan söylenir.
  await page.goto('/panel/basvurum')
  const send = async () => { await page.getByRole('button', { name: 'Gönder', exact: true }).click(); await page.getByRole('button', { name: 'Gönder ve kilitle' }).click() }
  await send()
  await expect(page.locator('.err').first()).toBeVisible()

  await page.getByLabel('Öğrenci numarası').fill(no)
  await page.getByLabel('Cep telefonu').fill('0532 111 22 33')
  await page.getByLabel('Fakülte ve bölüm').selectOption({ index: 1 })
  await page.getByLabel('Sınıf').selectOption('3')
  await page.getByLabel('Genel not ortalaması').fill('3,12')
  await page.getByLabel('Transkript').setInputFiles({ name: 'transkript.pdf', mimeType: 'application/pdf', buffer: PDF })
  await expect(page.getByText('Yüklendi:')).toBeVisible()
  await page.getByLabel('Programcı').check()
  await page.getByLabel(/Daha önce oyun/).selectOption({ index: 1 })
  await page.getByLabel(/Aydınlatma metnini/).check()
  await send()
  await expect(page.getByText(/alındı ve kilitlendi/)).toBeVisible()

  // Sayfa yenilense de form geri gelmez.
  await page.reload()
  await expect(page.getByLabel('Öğrenci numarası')).toHaveCount(0)
  await page.getByLabel('Düzeltilecek bilgi').fill('Sınıfımı yanlış seçtim.')
  await page.getByRole('button', { name: 'Düzeltme talep et' }).click()
  await expect(page.getByText(/organizatör onayı bekliyor/)).toBeVisible()

  const organizer = await (await browser.newContext()).newPage()
  await login(organizer, 'organizator@example.test')
  await organizer.goto(`/panel/basvurular?q=${no}`)
  await organizer.getByRole('link', { name: /Defne Uçtan/ }).first().click()
  await organizer.getByRole('button', { name: 'Düzeltmeye aç' }).click()
  await expect(organizer.getByText(/Düzeltme onaylandı/)).toBeVisible()
  await expect(async () => { await page.reload(); await expect(page.getByLabel('Öğrenci numarası')).toBeVisible({ timeout: 1000 }) }).toPass()
  await page.getByLabel('Sınıf').selectOption('2')
  await page.getByLabel(/Aydınlatma metnini/).check()
  await send()
  await expect(page.getByText(/alındı ve kilitlendi/)).toBeVisible()
  await expect(page.getByLabel('Düzeltilecek bilgi')).toHaveCount(0)
})

test('hatalı giriş hesabın var olup olmadığını söylemez', async ({ page }) => {
  const seen: string[] = []
  for (const email of ['aday@example.test', 'hic-olmayan@example.test']) {
    await page.goto('/giris')
    await page.getByLabel('E-posta').fill(email)
    await page.getByLabel('Parola').fill('yanlis-parola-123')
    await page.getByRole('main').getByRole('button', { name: 'Giriş yap' }).click()
    seen.push(await page.locator('.notice.bad').innerText())
  }
  expect(seen[0]).toBe(seen[1])
})
