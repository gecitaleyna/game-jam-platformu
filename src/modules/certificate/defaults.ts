import type { CertificateKind } from '@/generated/prisma/enums'

export const KINDS = ['PARTICIPANT', 'INSTRUCTOR', 'ASSISTANT', 'JUDGE', 'AWARD'] as const satisfies readonly CertificateKind[]
export const KIND_LABEL: Record<CertificateKind, string> = { PARTICIPANT: 'Katılımcı', INSTRUCTOR: 'Eğitmen', ASSISTANT: 'Yardımcı eğitmen', JUDGE: 'Jüri', AWARD: 'Ödül' }

export type TemplateValue = { enabled: boolean; title: string; body: string; needsAttend: boolean; needsGame: boolean; needsWork: boolean }
const base = { enabled: true, needsAttend: false, needsGame: false, needsWork: false }

/** Organizatör her birini etkinliği için değiştirebilir; dokunmadığı tür bu hâliyle çalışır. */
export const DEFAULTS: Record<CertificateKind, TemplateValue> = {
  PARTICIPANT: { ...base, needsAttend: true, title: 'Katılım Belgesi', body: '{etkinlik} kapsamında {tarih} tarihlerinde düzenlenen oyun geliştirme kampını ve game jam’i tamamlamıştır.' },
  INSTRUCTOR: { ...base, needsWork: true, title: 'Eğitmenlik Belgesi', body: '{etkinlik} kapsamında {egitim_sayisi} eğitimde toplam {sure} eğitmenlik yapmıştır. Katkısı için teşekkür ederiz.' },
  ASSISTANT: { ...base, needsWork: true, title: 'Yardımcı Eğitmenlik Belgesi', body: '{etkinlik} kapsamında {egitim_sayisi} eğitimde toplam {sure} yardımcı eğitmenlik yapmıştır. Katkısı için teşekkür ederiz.' },
  JUDGE: { ...base, needsWork: true, title: 'Jüri Üyeliği Belgesi', body: '{etkinlik} yarışmasında jüri üyesi olarak {oyun_sayisi} oyunu değerlendirmiştir. Katkısı için teşekkür ederiz.' },
  AWARD: { ...base, title: 'Ödül Belgesi', body: '{etkinlik} yarışmasında {takim} takımıyla geliştirdiği “{oyun}” oyunuyla “{odul}” ödülünü kazanmıştır.' },
}

const COMMON = { etkinlik: 'Etkinliğin adı', ad: 'Kişinin adı', tarih: 'Kampın başından jam’in sonuna tarih' }
export const VARS: Record<CertificateKind, Record<string, string>> = {
  PARTICIPANT: { ...COMMON, oran: 'Devam oranı', takim: 'Takımının adı', oyun: 'Oyununun adı' },
  INSTRUCTOR: { ...COMMON, egitim_sayisi: 'Verdiği eğitim sayısı', sure: 'Toplam süre' },
  ASSISTANT: { ...COMMON, egitim_sayisi: 'Verdiği eğitim sayısı', sure: 'Toplam süre' },
  JUDGE: { ...COMMON, oyun_sayisi: 'Değerlendirdiği oyun sayısı' },
  AWARD: { ...COMMON, takim: 'Takımın adı', oyun: 'Oyunun adı', odul: 'Ödülün adı' },
}
/** Hangi koşul hangi belgede anlamlı? */
export const RULES: Record<CertificateKind, { key: 'needsAttend' | 'needsGame' | 'needsWork'; label: string }[]> = {
  PARTICIPANT: [{ key: 'needsAttend', label: 'Devam koşulunu sağlamış olsun' }, { key: 'needsGame', label: 'Takımı oyun teslim etmiş olsun' }],
  INSTRUCTOR: [{ key: 'needsWork', label: 'En az bir eğitim vermiş olsun' }],
  ASSISTANT: [{ key: 'needsWork', label: 'En az bir eğitimde görev almış olsun' }],
  JUDGE: [{ key: 'needsWork', label: 'En az bir değerlendirme onaylamış olsun' }],
  AWARD: [],
}
export type Signer = { name: string; title: string }
