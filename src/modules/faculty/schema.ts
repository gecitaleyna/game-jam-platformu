import { z } from 'zod'
import { list, text } from '../event/schema'
import { uniqueNames } from '../finance/schema'

export const facultySchema = z.object({
  facultyId: z.union([z.literal(''), z.uuid()]).default(''),
  name: text(100, 'Fakültenin adını yaz.'),
  liste: list(z.object({ id: z.uuid().optional(), name: text(100, 'Bölümün adını yaz.'), active: z.boolean().default(false) }), 60).superRefine((v, ctx) => uniqueNames(v, ctx)),
})
export const facultyIdSchema = z.object({ facultyId: z.uuid() })
