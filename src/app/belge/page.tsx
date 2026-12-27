import type { Metadata } from 'next'
import { AuthLayout } from '@/ui/chrome'
import { VerifyForm } from '@/ui/certificate/verify-form'

export const metadata: Metadata = { title: 'Belge doğrulama' }

export default function VerifyPage() {
  return <AuthLayout title="Belge doğrula" intro="Belgenin üzerindeki numarayı yaz ya da karekodu telefonunla okut."><VerifyForm /></AuthLayout>
}
