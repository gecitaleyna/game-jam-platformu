import type { Metadata } from 'next'
import { extendJamAction, saveJamRulesAction, saveThemeAction } from '@/modules/jam/actions'
import { getThemeForEdit, listExtensions } from '@/modules/jam/jam'
import { requirePageUser } from '@/server/session'
import { ActionForm, Field, Submit } from '@/ui/form'
import { dayTime, localInput } from '@/ui/format'
import { loadEvent, type Params } from '../data'

export const metadata: Metadata = { title: 'Jam' }

export default async function JamSettings({ params }: Params) {
  const e = await loadEvent((await params).id)
  const [theme, extensions] = await Promise.all([getThemeForEdit(await requirePageUser(), e.id), listExtensions(e.id)])
  const now = new Date()
  const open = e.status !== 'ARCHIVED'
  const revealed = theme && theme.revealAt <= now
  return (
    <>
      <section className="card stack"><div className="row between"><h2>Yarışma teması</h2>{theme && <span className={`tag ${revealed ? 'ok' : 'warn'}`}>{revealed ? 'Açıklandı' : `Gizli, ${dayTime(theme.revealAt)} tarihinde açılacak`}</span>}</div>
        {revealed ? <><h3>{theme.title}</h3>{theme.description && <p className="body">{theme.description}</p>}<p className="soft small">{dayTime(theme.revealAt)} tarihinde açıklandı, artık değiştirilemez.</p></> : (
          <><p className="soft">Belirlediğin anda kendiliğinden açılır. O ana kadar organizatörler dışında kimse okuyamaz.</p>
            <ActionForm action={saveThemeAction}><input type="hidden" name="eventId" value={e.id} />
              <Field name="title" label="Tema" maxLength={120} defaultValue={theme?.title} autoComplete="off" /><Field name="description" label="Açıklama" optional rows={3} maxLength={3000} defaultValue={theme?.description} />
              <Field name="revealAt" label="Açıklanma zamanı" type="datetime-local" defaultValue={localInput(theme?.revealAt ?? e.jamStarts)} />{open && <div><Submit>Temayı kaydet</Submit></div>}
            </ActionForm></>
        )}
      </section>
      <section className="card stack"><h2>Yarışma kuralları</h2>
        <ActionForm action={saveJamRulesAction}><input type="hidden" name="eventId" value={e.id} /><Field name="jamRules" label="Kurallar" optional rows={6} defaultValue={e.jamRules.join('\n')} help="Her satır ayrı bir kural olur." />{open && <div><Submit>Kuralları kaydet</Submit></div>}</ActionForm>
      </section>
      <section className="card stack"><h2>Süre</h2>
        <dl className="facts"><div><dt>Başlangıç</dt><dd>{dayTime(e.jamStarts)}</dd></div><div><dt>Bitiş</dt><dd>{dayTime(e.jamEnds)}</dd></div><div><dt>Sonuçlar</dt><dd>{dayTime(e.resultsAt)}</dd></div></dl>
        {e.status === 'PUBLISHED' && now >= e.jamStarts && now < e.resultsAt ? (
          <ActionForm action={extendJamAction}><input type="hidden" name="eventId" value={e.id} />
            <div className="grid2"><Field name="minutes" label="Ek süre (dakika)" type="number" min={5} max={2880} defaultValue="60" /><Field name="reason" label="Gerekçe" maxLength={300} help="Katılımcılara gönderilir." /></div><div><Submit>Süreyi uzat</Submit></div></ActionForm>
        ) : now < e.jamStarts && <p className="soft">Jam başlayınca süreyi buradan uzatabilirsin. Başlamadan önce bitişi Genel sekmesinden değiştir.</p>}
        {extensions.map((x) => <div className="thread" key={x.id}><span>{dayTime(x.beforeEnds)} → <b>{dayTime(x.afterEnds)}</b></span><span>{x.reason}</span><span className="soft small">{x.actor.name}, {dayTime(x.createdAt)}</span></div>)}
      </section>
    </>
  )
}
