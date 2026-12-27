import type { Metadata } from 'next'
import Link from 'next/link'
import { activateAction } from '@/modules/auth/actions'
import { AuthLayout } from '@/ui/chrome'
import { ActionForm, Field, Submit } from '@/ui/form'

export const metadata: Metadata = { title: 'Hesabını aç', referrer: 'no-referrer', robots: { index: false } }

export default async function Activate({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token = '' } = await searchParams
  return (
    <AuthLayout title="Kabul edildin, hesabını aç" intro="Bir parola belirle, sonra katılımını onayla.">
      <ActionForm action={activateAction}>
        <input type="hidden" name="token" value={token} />
        <Field name="parola" label="Parola" type="password" autoComplete="new-password" help="En az 12 karakter." />
        <Field name="parolaTekrar" label="Parola (tekrar)" type="password" autoComplete="new-password" />
        <Submit>Hesabımı aç</Submit>
        <Link href="/parola-sifirla">Bağlantı çalışmıyorsa yeni bağlantı iste</Link>
      </ActionForm>
    </AuthLayout>
  )
}
