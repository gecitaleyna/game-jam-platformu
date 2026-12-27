import type { Metadata } from 'next'
import { resetAction } from '@/modules/auth/actions'
import { AuthLayout } from '@/ui/chrome'
import { ActionForm, Field, Submit } from '@/ui/form'

export const metadata: Metadata = { title: 'Yeni parola', referrer: 'no-referrer', robots: { index: false } }

export default async function Reset({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token = '' } = await searchParams
  return (
    <AuthLayout title="Yeni parolanı belirle" intro="Kaydedince bütün cihazlardaki oturumların kapanır.">
      <ActionForm action={resetAction}>
        <input type="hidden" name="token" value={token} />
        <Field name="parola" label="Yeni parola" type="password" autoComplete="new-password" help="En az 12 karakter." />
        <Field name="parolaTekrar" label="Yeni parola (tekrar)" type="password" autoComplete="new-password" />
        <Submit>Parolayı kaydet</Submit>
      </ActionForm>
    </AuthLayout>
  )
}
