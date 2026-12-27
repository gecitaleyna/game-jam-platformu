import type { Metadata } from 'next'
import Link from 'next/link'
import { checkInAction } from '@/modules/camp/actions'
import { currentSession } from '@/server/session'
import { AuthLayout } from '@/ui/chrome'
import { ActionForm, Submit } from '@/ui/form'

export const metadata: Metadata = { title: 'Yoklama', referrer: 'no-referrer', robots: { index: false } }

/** Kodu okutmak yoklama saymaz; kişi düğmeye basınca, kendi oturumuyla işlenir. */
export default async function CheckIn({ params, searchParams }: { params: Promise<{ codeId: string }>; searchParams: Promise<{ kod?: string | string[] }> }) {
  const [{ codeId }, { kod }, session] = await Promise.all([params, searchParams, currentSession()])
  if (!session) return <AuthLayout title="Önce giriş yap"><p className="notice warn">Kod kısa sürede değişir. Giriş yaptıktan sonra ekrandaki kodu yeniden okut.</p><Link className="btn" href="/giris">Giriş yap</Link></AuthLayout>
  return (
    <AuthLayout title="Yoklama" intro={<>{session.user.name} olarak işlenecek.</>}>
      <ActionForm action={checkInAction} hideOnSuccess><input type="hidden" name="codeId" value={codeId} /><input type="hidden" name="kod" value={typeof kod === 'string' ? kod : ''} /><Submit>Buradayım</Submit></ActionForm>
      <Link href="/panel/egitim">Eğitim programına git</Link>
    </AuthLayout>
  )
}
