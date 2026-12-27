'use server'

import { revalidatePath } from 'next/cache'
import { formAction } from '@/server/action'
import { requireUser } from '@/server/session'
import * as budget from './budget'
import * as s from './schema'
import * as sponsors from './sponsors'

const done = (message?: string) => {
  revalidatePath('/', 'layout')
  return { message }
}
export const saveTiersAction = formAction(s.tiersSchema, async (v) => done((await sponsors.saveTiers(await requireUser(), v), 'Kategoriler kaydedildi.')))
export const saveSponsorAction = formAction(s.sponsorSchema, async (v) => done((await sponsors.saveSponsor(await requireUser(), v), v.sponsorId ? 'Kaydedildi.' : 'Sponsor eklendi. Şimdi logosunu ve desteğini girebilirsin.')))
export const deleteSponsorAction = formAction(s.sponsorIdSchema, async ({ sponsorId }) => done((await sponsors.deleteSponsor(await requireUser(), sponsorId), 'Sponsor silindi.')))
export const addSupportAction = formAction(s.supportSchema, async (v) => done((await sponsors.addSupport(await requireUser(), v), 'Destek eklendi.')))
export const receiveSupportAction = formAction(s.receiveSchema, async (v) => done((await sponsors.receiveSupport(await requireUser(), v), undefined)))
export const deleteSupportAction = formAction(s.supportIdSchema, async ({ supportId }) => done((await sponsors.deleteSupport(await requireUser(), supportId), undefined)))
export const saveCategoriesAction = formAction(s.categoriesSchema, async (v) => done((await budget.saveCategories(await requireUser(), v), 'Bütçe planı kaydedildi.')))
export const saveEntryAction = formAction(s.entrySchema, async (v) => done((await budget.saveEntry(await requireUser(), v), v.entryId ? 'Kayıt düzeltildi.' : 'Kayıt eklendi.')))
export const deleteEntryAction = formAction(s.entryIdSchema, async ({ entryId }) => done((await budget.deleteEntry(await requireUser(), entryId), 'Kayıt silindi.')))
