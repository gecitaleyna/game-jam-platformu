import type { Metadata } from 'next'
import { listTeam } from '@/modules/camp/pay'
import { TrainingForm } from '@/ui/camp/training-form'
import { loadManagedCamp, type CampParams } from '../data'

export const metadata: Metadata = { title: 'Yeni eğitim' }

export default async function NewTraining({ params }: CampParams) {
  const { event } = await loadManagedCamp((await params).eventId)
  return <TrainingForm event={event} team={await listTeam(event.id)} />
}
