import type { Metadata } from 'next'
import Link from 'next/link'
import { verifyAction } from '@/modules/auth/actions'
import { AuthLayout } from '@/ui/chrome'
import { ActionForm, Field, Submit } from '@/ui/form'

/** Belirteç adreste olduğu için başka siteye Referer ile sızmasın. */
export const metadata: Metadata = { title: 'E-postanı doğrula', referrer: 'no-referrer', robots: { index: false } }

export default async function Verify({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams
  return (
    <AuthLayout title="E-postanı doğrula" intro="Hesabın sana ait olduğundan emin olmak için kayıt olurken seçtiğin parolayı yaz.">
      {token ? (
        <ActionForm action={verifyAction}>
          <input type="hidden" name="token" value={token} />
          <Field name="parola" label="Parola" type="password" autoComplete="current-password" />
          <Submit>Hesabımı aç</Submit>
          <Link href="/kayit">Bu kaydı ben yapmadım, yeniden kayıt ol</Link>
        </ActionForm>
      ) : <p className="notice bad">Bağlantı eksik. E-postandaki bağlantının tamamını aç.</p>}
    </AuthLayout>
  )
}
