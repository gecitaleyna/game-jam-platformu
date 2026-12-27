import { z } from 'zod'

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  DATABASE_URL: z.string().min(1),
  APP_URL: z.url(),
  /** Yüklenen oyunların çalıştığı ayrı adres */
  GAME_URL: z.url().transform((v) => new URL(v).origin),
  STUDENT_EMAIL_DOMAINS: z
    .string()
    .min(1)
    .transform((v) => v.split(',').map((d) => d.trim().toLowerCase())),
  MAIL_TRANSPORT: z.enum(['log', 'smtp']).default('log'),
  MAIL_FROM: z.string().default('Game Jam <no-reply@example.test>'),
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().default(587),
  SMTP_USER: z.string().optional(),
  SMTP_PASSWORD: z.string().optional(),
  CRON_SECRET: z.string().min(32),
  /** Bütün yüklemelerin toplam sınırı; ücretsiz depo 1 GB olduğu için altında tutulur */
  STORAGE_LIMIT_MB: z.coerce.number().int().positive().default(900),
  /** Boşsa dosyalar bilgisayardaki klasöre yazılır */
  SUPABASE_URL: z.preprocess((v) => v || undefined, z.url().transform((v) => new URL(v).origin).optional()),
  SUPABASE_SECRET_KEY: z.string().optional(),
  STORAGE_BUCKET: z.string().regex(/^[a-z0-9-]+$/).default('ozel'),
}).refine((v) => !v.SUPABASE_URL || (v.SUPABASE_SECRET_KEY?.length ?? 0) > 20, { path: ['SUPABASE_SECRET_KEY'], message: 'Depo anahtarı eksik' })
  .refine((v) => v.MAIL_TRANSPORT !== 'smtp' || (!!v.SMTP_HOST && !!v.SMTP_USER && !!v.SMTP_PASSWORD), { path: ['SMTP_HOST'], message: 'SMTP ayarları eksik' })
  .refine((v) => new URL(v.APP_URL).origin !== v.GAME_URL, { path: ['GAME_URL'], message: 'APP_URL ile aynı olamaz' })

let cached: z.infer<typeof schema> | undefined

/** Ortam değişkenleri ilk kullanımda doğrulanır; eksik ayarla uygulama sessizce çalışmaz. */
export function env() {
  if (cached) return cached
  const result = schema.safeParse(process.env)
  if (!result.success) {
    // Değerleri değil, yalnızca hatalı değişkenlerin adlarını yazıyoruz.
    const names = result.error.issues.map((i) => i.path.join('.')).join(', ')
    throw new Error(`Eksik veya hatalı ortam değişkenleri: ${names}`)
  }
  return (cached = result.data)
}
