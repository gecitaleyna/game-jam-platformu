import type { Metadata } from 'next'
import Link from 'next/link'
import { registerAction } from '@/modules/auth/actions'
import { env } from '@/server/env'
import { AuthLayout } from '@/ui/chrome'
import { ActionForm, Field, Submit } from '@/ui/form'

export const metadata: Metadata = { title: 'Kayıt ol' }

export default function Register() {
  const domain = env().STUDENT_EMAIL_DOMAINS[0]
  return (
    <AuthLayout title="İlk tohumu bırak" intro={<>Zaten hesabın var mı? <Link href="/giris">Giriş yap</Link></>}>
      <ActionForm action={registerAction} hideOnSuccess>
        <Field name="name" label="Ad soyad" autoComplete="name" />
        <Field name="email" label="Öğrenci e-postası" type="email" autoComplete="username" help={`@${domain} uzantılı adresini kullan.`} />
        <Field name="parola" label="Parola" type="password" autoComplete="new-password" help="En az 12 karakter. Birkaç kelimelik bir cümle iyi olur." />
        <Field name="parolaTekrar" label="Parola (tekrar)" type="password" autoComplete="new-password" />
        <p className="soft small">Bilgilerini nasıl kullandığımızı <Link href="/kvkk">aydınlatma metninde</Link> anlatıyoruz.</p>
        <Submit>Kayıt ol</Submit>
      </ActionForm>
    </AuthLayout>
  )
}
