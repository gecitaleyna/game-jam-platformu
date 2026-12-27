import { toCsv } from '@/server/csv'
import { randomUUID } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { answersSchema, coreSchema } from '@/modules/application/schema'
import { phaseOf } from '@/modules/event/service'
import { inkOn, parseTheme } from '@/modules/event/theme'
import { db } from '@/server/db'
import { queueMail, sendPendingMail } from '@/server/mail'
import { assertSafePdf } from '@/server/pdf-check'
import { can, eventScope } from '@/server/permissions'
import { makeEvent, makeUser, PDF } from './helpers'

const bytes = (s: string) => new TextEncoder().encode(s)

describe('yetki matrisi', () => {
  const grants = [{ role: 'ORGANIZER' as const, eventId: 'a' }, { role: 'JUDGE' as const, eventId: 'b' }]
  it('rolü yalnızca kendi etkinliğinde tanır', () => {
    expect(can(grants, 'application:read', 'a')).toBe(true)
    expect(can(grants, 'application:read', 'b')).toBe(false)
    expect(can(grants, 'application:read')).toBe(false)
    expect(can(grants, 'user:manage', 'a')).toBe(false)
    expect(eventScope(grants, 'application:read')).toEqual(['a'])
    expect(eventScope([{ role: 'SYSTEM_ADMIN', eventId: null }], 'application:read')).toBe('all')
  })
})

describe('dosya denetimi', () => {
  it('geçerli PDF kabul edilir, sahte ve etkin içerikli olan reddedilir', () => {
    expect(() => assertSafePdf(PDF)).not.toThrow()
    expect(() => assertSafePdf(bytes('MZ sahte.pdf %%EOF'))).toThrow('geçerli')
    expect(() => assertSafePdf(bytes('%PDF-1.4 /JavaScript (x) %%EOF'))).toThrow('çalıştırılabilir')
    expect(() => assertSafePdf(bytes('%PDF-1.4 /J#61vaScript (x) %%EOF'))).toThrow('çalıştırılabilir')
    expect(() => assertSafePdf(new Uint8Array(10 * 1024 * 1024 + 1))).toThrow('10 MB')
  })
})

describe('doğrulama', () => {
  it('telefon ve ortalamayı tek biçime getirir', () => {
    for (const v of ['0532 111 22 33', '+90 532 111 2233', '5321112233']) expect(coreSchema.shape.phone.parse(v)).toBe('+905321112233')
    expect(coreSchema.shape.gpa.parse('3,12')).toBe(3.12)
    expect(coreSchema.shape.gpa.safeParse('4,01').success).toBe(false)
  })
  it('dinamik alanın zorunluluğu panel ayarından gelir', () => {
    const field = { id: '1', key: 'x', label: 'Portfolyo', type: 'URL' as const, options: [] }
    expect(answersSchema([{ ...field, required: true }]).safeParse({ alan_x: '' }).success).toBe(false)
    expect(answersSchema([{ ...field, required: false }]).safeParse({ alan_x: '' }).success).toBe(true)
  })
})

describe('tema ve aşama', () => {
  it('bozuk veya zararlı tema değeri sayfaya ulaşmaz', () => {
    expect(parseTheme({ accent: 'red;}body{display:none' }).accent).toBe('#ff4a3d')
    expect(inkOn('#ffe08a')).toBe('#1b0710')
    expect(inkOn('#12402b')).toBe('#ffffff')
  })
  it('aşamayı tarihten hesaplar', () => {
    const d = (n: number) => new Date(2026, 0, n)
    const e = { status: 'PUBLISHED' as const, applicationOpens: d(1), applicationCloses: d(5), campStarts: d(6), jamStarts: d(9), jamEnds: d(11), resultsAt: d(12) }
    expect([0, 2, 5, 7, 10, 11, 13].map((n) => phaseOf(e, new Date(2026, 0, n, 1)))).toEqual(['YAKINDA', 'BASVURU', 'DEGERLENDIRME', 'KAMP', 'JAM', 'JURI', 'SONUC'])
  })
})

describe('e-posta kuyruğu', () => {
  it('hesap bağlantısı, sırada bekleyen toplu duyurudan önce gider', async () => {
    const [event, user, bulk, account] = [await makeEvent(), await makeUser(), randomUUID(), randomUUID()]
    await db.$transaction(async (tx) => { await queueMail(tx, { dedupeKey: bulk, to: user.email, subject: 'duyuru', body: '-', eventId: event.id }); await queueMail(tx, { dedupeKey: account, to: user.email, subject: 'doğrula', body: '-' }) })
    const line = await db.emailOutbox.findMany({ where: { dedupeKey: { in: [bulk, account] } }, orderBy: { nextTryAt: 'asc' } })
    expect(line.map((m) => m.subject)).toEqual(['doğrula', 'duyuru'])
  })

  it('aynı bildirimi iki kez oluşturmaz, hatada kaydı korur ve yeniden dener', async () => {
    const to = (await makeUser()).email
    const key = randomUUID()
    const mail = { dedupeKey: key, to, subject: 's', body: 'gizli' }
    await db.$transaction((tx) => queueMail(tx, mail))
    await db.$transaction((tx) => queueMail(tx, mail))
    const where = { dedupeKey: key }
    await sendPendingMail(1, async () => { throw new Error('SMTP kapalı') }, key)
    expect(await db.emailOutbox.findUnique({ where })).toMatchObject({ status: 'PENDING', attempts: 1, lastError: 'SMTP kapalı' })
    await db.emailOutbox.update({ where, data: { nextTryAt: new Date(0) } })
    const got: string[] = []
    await Promise.all([1, 2].map(() => sendPendingMail(1, async (m) => { got.push(m.to) }, key)))
    expect(got).toHaveLength(1)
    expect(await db.emailOutbox.findUnique({ where })).toMatchObject({ status: 'SENT', body: '' })
  })
})

it('CSV: formül hücresi etkisizleşir, eksi tutar sayı kalır', () => {
  expect(toCsv([['=1+1', '-250,50', '-5', '-5+cmd', 'a;b']])).toBe('\uFEFF\'=1+1;-250,50;-5;\'-5+cmd;"a;b"\r\n')
})
