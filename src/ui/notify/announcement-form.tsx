'use client'

import { useContext } from 'react'
import { saveAnnouncementAction } from '@/modules/notify/actions'
import { AUDIENCE, AUDIENCE_LABEL } from '@/modules/notify/schema'
import { ActionForm, Check, Field, FormContext, Submit } from '../form'

type Value = { id: string; title: string; body: string; audience: string[]; onEventPage: boolean; byMail: boolean; publishAt: string }

function Audience({ selected }: { selected: string[] }) {
  const error = useContext(FormContext).fields?.kime
  return (
    <fieldset aria-describedby={error ? 'kime-hata' : undefined}><legend>Kimler görsün?</legend>
      <div className="checks">{AUDIENCE.map((a) => <Check key={a} name={`kime_${a}`} label={AUDIENCE_LABEL[a]} defaultChecked={selected.includes(a)} />)}</div>
      {error && <div className="field"><span className="err" id="kime-hata">{error}</span></div>}
    </fieldset>
  )
}

export function AnnouncementForm({ eventId, value }: { eventId: string; value?: Value }) {
  return (
    <ActionForm action={saveAnnouncementAction}>
      <input type="hidden" name="eventId" value={eventId} /><input type="hidden" name="announcementId" value={value?.id ?? ''} />
      <Field name="title" label="Başlık" maxLength={120} defaultValue={value?.title} />
      <Field name="body" label="Metin" rows={5} defaultValue={value?.body} />
      <Audience selected={value?.audience ?? ['PARTICIPANT']} />
      <div className="checks"><Check name="byMail" label="E-postayla da gönder" defaultChecked={value?.byMail ?? true} /><Check name="onEventPage" label="Etkinliğin herkese açık sayfasında da göster" defaultChecked={value?.onEventPage ?? false} /></div>
      <Field name="publishAt" label="Gönderim zamanı" type="datetime-local" optional help="Boş bırakırsan hemen gider." defaultValue={value?.publishAt} />
      <div><Submit>{value ? 'Değişikliği kaydet' : 'Duyuruyu kaydet'}</Submit></div>
    </ActionForm>
  )
}
