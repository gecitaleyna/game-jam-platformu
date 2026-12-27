import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { loginAction } from '@/modules/auth/actions'
import { currentSession } from '@/server/session'
import { AuthLayout } from '@/ui/chrome'
import { ActionForm, Field, Submit } from '@/ui/form'

export const metadata: Metadata = { title: 'Giriş yap' }

export default async function Login({ searchParams }: { searchParams: Promise<{ durum?: string }> }) {
  if (await currentSession()) redirect('/panel')
  const { durum } = await searchParams
  return (
    <AuthLayout title="Bahçeye dön" intro={<>Hesabın yok mu? <Link href="/kayit">Kayıt ol</Link></>}>
      {durum === 'parola-yenilendi' && <p className="notice ok">Parolan yenilendi. Yeni parolanla giriş yap.</p>}
      {durum === 'hesap-silindi' && <p className="notice ok">Hesabın ve kişisel verilerin silindi. Onay e-postası gönderdik.</p>}
      <ActionForm action={loginAction}>
        <Field name="email" label="E-posta" type="email" autoComplete="username" />
        <Field name="parola" label="Parola" type="password" autoComplete="current-password" />
        <Submit>Giriş yap</Submit>
        <Link href="/parola-sifirla">Parolamı unuttum</Link>
      </ActionForm>
    </AuthLayout>
  )
}
