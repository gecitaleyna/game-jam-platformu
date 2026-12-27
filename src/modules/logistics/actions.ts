'use server'

import { revalidatePath } from 'next/cache'
import { formAction } from '@/server/action'
import { requireUser } from '@/server/session'
import * as resources from './resources'
import * as s from './schema'
import * as tasks from './tasks'

const done = (message?: string) => {
  revalidatePath('/', 'layout')
  return { message }
}
export const saveWorkspacesAction = formAction(s.workspacesSchema, async (v) => done((await resources.saveWorkspaces(await requireUser(), v), 'Alanlar kaydedildi.')))
export const placeTeamAction = formAction(s.placeSchema, async (v) => done((await resources.placeTeam(await requireUser(), v), v.workspaceId ? 'Yerleştirildi.' : 'Takım alandan çıkarıldı.')))
export const saveEquipmentAction = formAction(s.equipmentSchema, async (v) => done((await resources.saveEquipment(await requireUser(), v), 'Envanter kaydedildi.')))
export const allocateAction = formAction(s.allocateSchema, async (v) => done((await resources.allocate(await requireUser(), v), 'Ekipman verildi.')))
export const returnAction = formAction(s.allocationIdSchema, async ({ allocationId }) => done((await resources.returnAllocation(await requireUser(), allocationId), undefined)))
export const saveMealAction = formAction(s.mealSchema, async (v) => done((await resources.saveMeal(await requireUser(), v), v.mealId ? 'Öğün kaydedildi.' : 'Öğün eklendi.')))
export const deleteMealAction = formAction(s.mealIdSchema, async ({ mealId }) => done((await resources.deleteMeal(await requireUser(), mealId), 'Öğün silindi.')))
export const saveTaskAction = formAction(s.taskSchema, async (v) => done((await tasks.saveTask(await requireUser(), v), v.taskId ? 'Görev kaydedildi.' : 'Görev eklendi.')))
export const taskStatusAction = formAction(s.taskStatusSchema, async (v) => done((await tasks.setTaskStatus(await requireUser(), v), undefined)))
export const deleteTaskAction = formAction(s.taskIdSchema, async ({ taskId }) => done((await tasks.deleteTask(await requireUser(), taskId), 'Görev silindi.')))
