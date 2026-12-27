import { PrismaPg } from '@prisma/adapter-pg'
import { Prisma, PrismaClient } from '@/generated/prisma/client'

const store = globalThis as unknown as { prisma?: PrismaClient }

function create() {
  // Yönetilen veritabanının sertifikası kendi kök sertifikasıyla doğrulanır; doğrulamayı kapatmak yerine kök ortamdan verilir.
  const ca = process.env.DATABASE_CA?.replaceAll('\\n', '\n')
  // Son dakika kalabalığında istek düşmesin: boş bağlantı için 2 yerine 20 saniye beklenir.
  return new PrismaClient({ transactionOptions: { maxWait: 20_000, timeout: 15_000 }, adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL, max: Number(process.env.DATABASE_POOL) || 10, ...(ca && { ssl: { ca } }) }) })
}

/** Geliştirmede her dosya değişiminde yeni bağlantı havuzu açılmasın diye tek örnek tutulur. */
export const db = (store.prisma ??= create())

export type Tx = Prisma.TransactionClient

export const isUniqueViolation = (e: unknown) =>
  e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002'
