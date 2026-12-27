import { z } from 'zod'
import { optionalMoney } from '../camp/schema'
import { list, localDate, text, whole } from '../event/schema'
import { uniqueNames } from '../finance/schema'

export const EVENT_TASK_LABEL = { TODO: 'Yapılacak', DOING: 'Sürüyor', DONE: 'Bitti' } as const

const id = z.uuid().optional()
const maybeId = z.union([z.literal(''), z.uuid()]).default('')
const optional = (max: number) => z.string().trim().max(max, `En fazla ${max} karakter yaz.`).default('')

export const workspacesSchema = z.object({ eventId: z.uuid(), liste: list(z.object({ id, name: text(60, 'Alanın adını yaz.'), capacity: whole(1, 1000), note: optional(200) }), 40).superRefine((v, ctx) => uniqueNames(v, ctx)) })
export const placeSchema = z.object({ eventId: z.uuid(), teamId: z.uuid(), workspaceId: maybeId })
export const equipmentSchema = z.object({ eventId: z.uuid(), liste: list(z.object({ id, name: text(80, 'Ekipmanın adını yaz.'), detail: optional(200), quantity: whole(1, 10_000) }), 80).superRefine((v, ctx) => uniqueNames(v, ctx)) })
export const allocateSchema = z.object({ equipmentId: z.uuid('Bir ekipman seç.'), target: z.string().regex(/^(takim|alan):[0-9a-f-]{36}$/, 'Takım ya da alan seç.'), quantity: whole(1, 10_000) })
export const allocationIdSchema = z.object({ allocationId: z.uuid() })
export const mealSchema = z.object({ eventId: z.uuid(), mealId: maybeId, name: text(80, 'Öğünün adını yaz.'), menu: optional(400), location: text(120, 'Yer yaz.'), servesAt: localDate, servings: whole(1, 5000), unit: optionalMoney.default(null), paid: optionalMoney.default(null) })
export const mealIdSchema = z.object({ mealId: z.uuid() })
export const taskSchema = z.object({ eventId: z.uuid(), taskId: maybeId, title: text(120, 'Görevi yaz.'), detail: optional(1000), assigneeId: maybeId, dueAt: z.union([z.literal(''), localDate]).default('') })
export const taskStatusSchema = z.object({ taskId: z.uuid(), status: z.enum(['TODO', 'DOING', 'DONE']) })
export const taskIdSchema = z.object({ taskId: z.uuid() })
