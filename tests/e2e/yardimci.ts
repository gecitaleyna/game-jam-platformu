import { randomInt } from 'node:crypto'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { expect, type Browser, type Page } from '@playwright/test'

export const PAROLA = process.env.E2E_PAROLA!
export const PDF = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\n%%EOF')
export const newStudent = () => { const no = `2026${randomInt(10 ** 7, 10 ** 8)}`; return { no, email: `${no}@ogr.balikesir.edu.tr` } }

export async function login(page: Page, email: string, password = PAROLA) {
  await page.goto('/giris')
  await page.getByLabel('E-posta').fill(email)
  await page.getByLabel('Parola').fill(password)
  await page.getByRole('main').getByRole('button', { name: 'Giriş yap' }).click()
  await expect(page).toHaveURL(/\/panel/)
}
/** Her rol kendi tarayıcı oturumunda açılır. */
export async function as(browser: Browser, account: string) {
  const page = await (await browser.newContext()).newPage()
  await login(page, `${account}@example.test`)
  return page
}

/** E-postalar testte klasöre yazılır; son gelen iletideki bağlantı okunur. */
export async function mailLink(email: string, part: string) {
  const dir = path.join('storage', 'mail'), key = email.replace(/[^a-z0-9]/gi, '_')
  let found: string | undefined
  await expect.poll(() => {
    // Temiz makinede klasör ilk e-postayla oluşur.
    if (!existsSync(dir)) return false
    for (const f of readdirSync(dir).filter((n) => n.includes(key)).sort().reverse()) {
      found = readFileSync(path.join(dir, f), 'utf8').match(new RegExp(`https?://\\S*${part}\\S*`))?.[0]
      if (found) return true
    }
    return false
  }).toBe(true)
  return found!
}
