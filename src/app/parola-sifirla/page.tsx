import type { Metadata } from 'next'
import Link from 'next/link'
import { forgotAction } from '@/modules/auth/actions'
import { AuthLayout } from '@/ui/chrome'
import { ActionForm, Field, Submit } from '@/ui/form'

export const metadata: Metadata = { title: 'Parolanı sıfırla' }

export default function Forgot() {
  return (
    <AuthLayout title="Parolanı sıfırla" intro={<Link href="/giris">Girişe dön</Link>}>
      <ActionForm action={forgotAction} hideOnSuccess>
        <Field name="email" label="E-posta" type="email" autoComplete="username" />
        <Submit>Bağlantı gönder</Submit>
      </ActionForm>
    </AuthLayout>
  )
}
