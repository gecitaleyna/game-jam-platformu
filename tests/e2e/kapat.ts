import { stopBox } from './ortam'

/** Windows'ta sunucu süreci zorla kapatılır; geçici veritabanı bu yüzden burada durdurulur. */
export default function teardown() {
  if (!process.env.E2E_DATABASE_URL) stopBox()
}
