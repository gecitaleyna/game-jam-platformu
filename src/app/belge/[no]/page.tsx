import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { verifyCertificate } from '@/modules/certificate/certificates'
import { KIND_LABEL } from '@/modules/certificate/defaults'
import { cleanNumber } from '@/modules/certificate/schema'
import { AppError } from '@/server/errors'
import { rateLimit } from '@/server/rate-limit'
import { clientIp } from '@/server/session'
import { AuthLayout } from '@/ui/chrome'
import { VerifyForm } from '@/ui/certificate/verify-form'
import { dayYear } from '@/ui/format'

/** Kişi adı içerdiği için arama motorlarına kapalıdır. */
export const metadata: Metadata = { title: 'Belge doğrulama', robots: { index: false } }

export default async function VerifyResult({ params }: { params: Promise<{ no: string }> }) {
  const raw = decodeURIComponent((await params).no)
  const number = cleanNumber(raw)
  if (number && number !== raw) redirect(`/belge/${number}`)
  const busy = await rateLimit(`belge:${await clientIp()}`, 60, 600).then(() => false, (e: unknown) => { if (e instanceof AppError) return true; throw e })
  if (busy) return <AuthLayout title="Biraz bekle"><p className="notice warn">Kısa sürede çok fazla sorgu yapıldı. Birkaç dakika sonra yeniden dene.</p></AuthLayout>
  const c = number ? await verifyCertificate(number) : null
  if (!c) return <AuthLayout title="Belge bulunamadı"><p className="notice bad">Bu numarayla verilmiş bir belge yok. Numarayı belgedeki gibi yazdığından emin ol.</p><VerifyForm /></AuthLayout>
  return (
    <AuthLayout title={c.revokedAt ? 'Belge iptal edilmiş' : 'Belge geçerli'}>
      <p className={`notice ${c.revokedAt ? 'bad' : 'ok'}`}>{c.revokedAt ? `Bu belge ${dayYear(c.revokedAt)} tarihinde iptal edildi, geçerli sayılmaz.` : 'Bu numara bu platformda düzenlenmiş gerçek bir belgeye ait. Aşağıdaki bilgiler elindeki belgeyle aynı olmalı.'}</p>
      <dl className="facts one"><div><dt>Belge sahibi</dt><dd>{c.personName}</dd></div><div><dt>Belge</dt><dd>{c.title} ({KIND_LABEL[c.kind]})</dd></div><div><dt>Etkinlik</dt><dd>{c.event.status === 'DRAFT' ? c.eventName : <Link href={`/etkinlik/${c.event.slug}`}>{c.eventName}</Link>}</dd></div><div><dt>Düzenlenme</dt><dd>{dayYear(c.issuedAt)}</dd></div><div><dt>Numara</dt><dd className="num">{c.number}</dd></div></dl>
      <Link href="/belge">Başka bir belge doğrula</Link>
    </AuthLayout>
  )
}
