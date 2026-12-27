import type { InputKind } from '@/generated/prisma/enums'

/** PDF'deki varsayılan: iki kavram, iki renk, bir cümle. Organizatör değiştirebilir. */
export const DEFAULT_INPUTS: { kind: InputKind; label: string; count: number; position: number }[] = [
  { kind: 'WORD', label: 'Kavram', count: 2, position: 0 }, { kind: 'COLOR', label: 'Renk', count: 2, position: 1 }, { kind: 'SENTENCE', label: 'Cümle', count: 1, position: 2 },
]
