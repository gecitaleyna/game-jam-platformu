import type { Metadata } from 'next'
import { addMemberAction, removeMemberAction } from '@/modules/camp/actions'
import { listTeam } from '@/modules/camp/pay'
import { ROLE_LABEL } from '@/server/permissions'
import { ActionForm, ConfirmButton, Field, Submit } from '@/ui/form'
import { loadEvent, type Params } from '../data'

export const metadata: Metadata = { title: 'Ekip' }

export default async function Team({ params }: Params) {
  const e = await loadEvent((await params).id)
  const team = await listTeam(e.id)
  const open = e.status !== 'ARCHIVED'
  return (
    <>
      <section className="card stack"><h2>Etkinliğin ekibi</h2>
        {team.length === 0 && <p className="soft">Henüz kimse eklenmedi.</p>}
        {team.map((m) => (
          <div key={m.id} className="row between"><span><b>{m.user.name}</b> <span className="soft small">{m.user.email}</span></span>
            <div className="row">{!m.user.ready && <span className="tag warn">Hesabını açmadı</span>}<span className="tag">{ROLE_LABEL[m.role]}</span>
              {open && m.role !== 'ORGANIZER' && <ActionForm action={removeMemberAction}><input type="hidden" name="assignmentId" value={m.id} /><ConfirmButton className="btn ghost sm" title="Ekipten çıkaralım mı?" text={`${m.user.name} bu etkinlikte “${ROLE_LABEL[m.role]}” yetkilerini hemen kaybeder. Geçmiş hakedişleri korunur.`} confirm="Ekipten çıkar">Çıkar</ConfirmButton></ActionForm>}
            </div>
          </div>
        ))}
        <p className="soft small">Organizatörleri yalnızca sistem yöneticisi atar.</p>
      </section>
      {open && (
        <section className="card stack"><h2>Kişi ekle</h2><p className="soft">Hesabı yoksa parolasını belirleyeceği tek kullanımlık bir bağlantı gönderilir.</p>
          <ActionForm action={addMemberAction}><input type="hidden" name="eventId" value={e.id} />
            <div className="grid2"><Field name="name" label="Ad soyad" autoComplete="off" /><Field name="email" label="E-posta" type="email" autoComplete="off" /><Field name="role" label="Görev" options={(['INSTRUCTOR', 'ASSISTANT', 'JUDGE'] as const).map((value) => ({ value, label: ROLE_LABEL[value] }))} /></div>
            <div><Submit>Ekibe ekle</Submit></div>
          </ActionForm>
        </section>
      )}
    </>
  )
}
