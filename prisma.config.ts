import 'dotenv/config'
import { defineConfig } from 'prisma/config'

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations', seed: 'tsx prisma/seed.ts' },
  // "prisma generate" veritabanı istemez; bu yüzden değişken yoksa hata vermiyoruz.
  // Sunucusuz ortamda uygulama bağlantı havuzuna gider; şema değişikliği oturum bağlantısı ister (DIRECT_URL).
  datasource: { url: process.env.DIRECT_URL || process.env.DATABASE_URL || '' },
})
