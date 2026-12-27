import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { z } from 'zod'
import { trainingStatusAction } from '@/modules/camp/actions'
import { listTeam } from '@/modules/camp/pay'
import { getTraining } from '@/modules/camp/training'
import { TrainingForm } from '@/ui/camp/training-form'
import { ActionForm, ConfirmButton } from '@/ui/form'
import { loadManagedCamp, type TrainingParams } from '../../data'

export const metadata: Metadata = { title: 'Eğitimi düzenle' }

export default async function EditTraining({ params }: TrainingParams) {
  const { eventId, trainingId } = await params
  const { user, event } = await loadManagedCamp(eventId)
  const t = z.uuid().safeParse(trainingId).success ? await getTraining(user, event.id, trainingId) : null
  if (!t) notFound()
  const off = t.status === 'CANCELLED'
  return (
    <>
      <div className="row between"><Link href={`/panel/egitim/${event.id}/${t.id}`}>Eğitime dön</Link>
        <ActionForm action={trainingStatusAction}><input type="hidden" name="trainingId" value={t.id} /><input type="hidden" name="status" value={off ? 'PLANNED' : 'CANCELLED'} />
          <ConfirmButton className={`btn sm ${off ? 'leaf' : 'bad'}`} title={off ? 'Eğitimi programa geri alalım mı?' : 'Eğitimi iptal edelim mi?'} text="Katılımcılara ve eğitmenlere e-posta gider." confirm={off ? 'Geri al' : 'Eğitimi iptal et'}>{off ? 'Programa geri al' : 'Eğitimi iptal et'}</ConfirmButton>
        </ActionForm>
      </div>
      {off && <p className="notice warn">Bu eğitim iptal edildi.</p>}
      <TrainingForm event={event} team={await listTeam(event.id)} training={t} />
    </>
  )
}
