'use server'

import { revalidatePath } from 'next/cache'
import { formAction } from '@/server/action'
import { requirePermission } from '@/server/session'
import { facultyIdSchema, facultySchema } from './schema'
import { deleteFaculty, saveFaculty } from './service'

const done = (message: string) => {
  revalidatePath('/panel', 'layout')
  return { message }
}

export const saveFacultyAction = formAction(facultySchema, async (input) => {
  const admin = await requirePermission('user:manage')
  await saveFaculty(admin.id, input)
  return done(input.facultyId ? 'Fakülte kaydedildi.' : 'Fakülte eklendi.')
})

export const deleteFacultyAction = formAction(facultyIdSchema, async ({ facultyId }) => {
  const admin = await requirePermission('user:manage')
  await deleteFaculty(admin.id, facultyId)
  return done('Fakülte silindi.')
})
