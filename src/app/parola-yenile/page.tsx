import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { currentSession } from '@/server/session'
import { AuthLayout } from '@/ui/chrome'
import { PasswordForm } from '@/ui/password-form'

export const metadata: Metadata = { title: 'Parolanı değiştir' }

export default async function ForcedChange() {
  const session = await currentSession()
  if (!session) redirect('/giris')
  if (!session.user.mustChangePassword) redirect('/panel')
  return <AuthLayout title="Geçici parolanı değiştir" intro="Devam etmeden önce yalnızca senin bildiğin bir parola seç."><PasswordForm /></AuthLayout>
}
