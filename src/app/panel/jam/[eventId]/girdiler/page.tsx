import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { saveMyInputsAction } from '@/modules/jam/actions'
import { getMyInputs, inputsDueAt, inputsOpen } from '@/modules/jam/inputs'
import { INPUT_LIMIT } from '@/modules/jam/schema'
import { ActionForm, Field, Submit } from '@/ui/form'
import { dayTime } from '@/ui/format'
import { ColorField } from '@/ui/jam/color-field'
import { TeamFlower } from '@/ui/jam/team-flower'
import { loadCamp, type CampParams } from '../../../egitim/[eventId]/data'

export const metadata: Metadata = { title: 'Girdilerim' }

export default async function MyInputs({ params }: CampParams) {
  const { user, event } = await loadCamp((await params).eventId)
  const mine = await getMyInputs(user, event.id)
  if (!mine) notFound()
  const open = inputsOpen(event)
  const slots = mine.types.flatMap((t) => Array.from({ length: t.count }, (_, slot) => ({ t, slot, name: `girdi_${t.id}_${slot}`, label: t.count > 1 ? `${slot + 1}. ${t.label.toLocaleLowerCase('tr')}` : t.label, value: mine.entries.find((e) => e.typeId === t.id && e.slot === slot)?.value ?? '' })))
  const colors = slots.filter((s) => s.t.kind === 'COLOR' && s.value).map((s) => s.value)
  return (
    <div className="sidecol">
      <section className="card stack"><h2>Yaratıcı girdilerin</h2>
        <p className="soft">{open ? `Takımın oyununu bunlardan ilham alarak kuracak. ${dayTime(inputsDueAt(event))} tarihine kadar değiştirebilirsin.` : 'Girdiler kapandı, artık değiştirilemez.'}</p>
        {!slots.length && <p className="soft">Bu etkinlikte girdi istenmiyor.</p>}
        {open && slots.length > 0 ? (
          <ActionForm action={saveMyInputsAction}><input type="hidden" name="eventId" value={event.id} />
            <div className="grid2">{slots.map(({ t, name, label, value }) => t.kind === 'COLOR' ? <ColorField key={name} name={name} label={label} initial={value} /> : <div key={name} style={t.kind === 'SENTENCE' ? { gridColumn: '1 / -1' } : undefined}><Field name={name} label={label} defaultValue={value} maxLength={INPUT_LIMIT[t.kind]} autoComplete="off" /></div>)}</div>
            <div><Submit>Kaydet</Submit></div>
          </ActionForm>
        ) : <dl className="facts">{slots.map((s) => <div key={s.name}><dt>{s.label}</dt><dd>{s.t.kind === 'COLOR' && s.value && <i className="dot" style={{ background: s.value }} />}{s.value || 'Boş'}</dd></div>)}</dl>}
      </section>
      <section className="card stack" style={{ justifyItems: 'center', textAlign: 'center' }}><TeamFlower number={2} colors={colors.length ? colors : ['#c9b8c0']} size={150} /><p className="soft">{colors.length ? 'Seçtiğin renkler takımının çiçeğinde açacak.' : 'Renk seçince çiçeğin burada açar.'}</p><p className="soft small">Girdilerini takımlar açıklanana kadar başka katılımcı göremez; sonra yalnızca kendi takımın görür.</p></section>
    </div>
  )
}
