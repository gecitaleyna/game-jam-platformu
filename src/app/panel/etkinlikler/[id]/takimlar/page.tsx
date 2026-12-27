import type { Metadata } from 'next'
import Link from 'next/link'
import { drawAction, moveMemberAction, publishTeamsAction, removeParticipantAction, saveTeamSettingsAction } from '@/modules/jam/actions'
import { CATEGORY_SHORT, METHOD_LABEL } from '@/modules/jam/schema'
import { getTeamBoard } from '@/modules/jam/teams'
import { requirePageUser } from '@/server/session'
import { ActionForm, Check, ConfirmButton, Field, Submit } from '@/ui/form'
import { dayTime, points } from '@/ui/format'
import { TeamMark } from '@/ui/jam/team-flower'
import { loadEvent, type Params } from '../data'

export const metadata: Metadata = { title: 'Takımlar' }

export default async function TeamBuilder({ params }: Params) {
  const e = await loadEvent((await params).id)
  const { people, teams, draws, changes } = (await getTeamBoard(await requirePageUser(), e.id))!
  const open = e.status !== 'ARCHIVED'
  const published = !!e.teamsPublishedAt
  const need = { PROGRAMMER: e.teamProgrammers * e.teamCount, DESIGNER: e.teamDesigners * e.teamCount }
  const have = (c: 'PROGRAMMER' | 'DESIGNER') => people.filter((p) => p.category === c).length
  const person = new Map(people.map((p) => [p.id, p]))
  const outside = people.filter((p) => !p.placed)
  const average = (ids: string[]) => { const s = ids.flatMap((id) => person.get(id)?.score ?? []); return s.length ? s.reduce((a, b) => a + b) / s.length : null }
  const choices = [...teams.flatMap((t) => t.members.map((m) => ({ value: m.userId, label: `${m.user.name} (${CATEGORY_SHORT[m.category]})`, group: t.name }))), ...outside.map((p) => ({ value: p.id, label: `${p.name}${p.category ? ` (${CATEGORY_SHORT[p.category]})` : ''}`, group: 'Takımsız' }))]
  return (
    <>
      {!published && (
        <div className="grid2" style={{ alignItems: 'start' }}>
          <section className="card stack"><h2>1. Dağılım</h2>
            <ActionForm action={saveTeamSettingsAction}><input type="hidden" name="eventId" value={e.id} />
              <Field name="teamCount" label="Takım sayısı" type="number" min={1} max={200} defaultValue={String(e.teamCount)} />
              <Field name="teamProgrammers" label="Her takımda programcı" type="number" min={0} max={20} defaultValue={String(e.teamProgrammers)} />
              <Field name="teamDesigners" label="Her takımda tasarımcı" type="number" min={0} max={20} defaultValue={String(e.teamDesigners)} />
              {open && <div><Submit className="btn ghost">Dağılımı kaydet</Submit></div>}
            </ActionForm>
          </section>
          <section className="card stack"><h2>2. Oluştur</h2>
            {(['PROGRAMMER', 'DESIGNER'] as const).map((c) => <div key={c} className="row between"><span>{CATEGORY_SHORT[c]}</span><span className={`tag num ${have(c) >= need[c] ? 'ok' : 'bad'}`}>{have(c)} kişi var, {need[c]} gerekli</span></div>)}
            {open && <ActionForm action={drawAction}><input type="hidden" name="eventId" value={e.id} />
              <Field name="method" label="Yöntem" options={[{ value: 'BALANCED', label: 'Dengeli' }, { value: 'RANDOM', label: 'Rastgele' }]} defaultValue="BALANCED" emptyLabel="Yöntem seç" help="Dengeli yöntem puan ve sınıf ortalamalarını eşitler, aynı bölümden kişileri ayırır." />
              <Check name="onlyEligible" label="Yalnızca devam koşulunu sağlayanlar" defaultChecked={false} />
              <div><Submit className={teams.length ? 'btn ghost' : 'btn'}>{teams.length ? 'Yeniden oluştur' : 'Takımları oluştur'}</Submit></div>
            </ActionForm>}
          </section>
        </div>
      )}

      {teams.length > 0 && (
        <section className="stack"><div className="row between"><h2>{published ? 'Takımlar' : '3. Ön izleme'}</h2>
          {published ? <span className="tag ok">{dayTime(e.teamsPublishedAt!)} tarihinde açıklandı</span> : open && <ActionForm action={publishTeamsAction}><input type="hidden" name="eventId" value={e.id} /><ConfirmButton title="Takımları açıklayalım mı?" text={`${teams.length} takım herkese e-postayla duyurulur. Açıkladıktan sonra yeniden oluşturulamaz, yalnızca kişileri taşıyabilirsin.`} confirm="Açıkla">Takımları açıkla</ConfirmButton></ActionForm>}</div>
          {!published && <p className="soft">Bu ön izlemeyi yalnızca organizatörler görür.</p>}
          <div className="teams">
            {teams.map((t) => {
              const count = (c: string) => t.members.filter((m) => m.category === c).length
              const off = count('PROGRAMMER') !== e.teamProgrammers || count('DESIGNER') !== e.teamDesigners
              const score = average(t.members.map((m) => m.userId))
              return (
                <section className="card stack" key={t.id}><div className="row"><TeamMark team={t} size={48} /><h3>{published ? <Link href={`/panel/jam/${e.id}/takim/${t.id}`}>{t.name}</Link> : t.name}</h3></div>
                  <ul className="plain">{t.members.map((m) => { const p = person.get(m.userId); return <li key={m.userId}><b>{m.user.name}</b><br /><span className="soft small">{[CATEGORY_SHORT[m.category], p?.classYear && `${p.classYear}. sınıf`, p?.department].filter(Boolean).join(', ')}</span></li> })}</ul>
                  {score !== null && <span className="soft small">Ortalama puan <b className="num">{points(Math.round(score * 10) / 10)}</b></span>}
                  {off && <p className="notice warn small">{count('PROGRAMMER')} programcı, {count('DESIGNER')} tasarımcı</p>}
                </section>
              )
            })}
          </div>
          {outside.length > 0 && <p className="notice warn">Takımsız: {outside.map((p) => p.name).join(', ')}</p>}
        </section>
      )}

      {open && teams.length > 0 && (
        <section className="card stack"><h2>Elle değiştir</h2>
          <ActionForm action={moveMemberAction}><input type="hidden" name="eventId" value={e.id} />
            <div className="grid2"><Field name="userId" label="Kişi" options={choices} /><Field name="teamId" label="Yeni takımı" optional emptyLabel="Takımsız bırak" options={teams.map((t) => ({ value: t.id, label: t.name }))} />
              {people.some((p) => !p.category) && <Field name="category" label="Görevi" optional options={Object.entries(CATEGORY_SHORT).map(([value, label]) => ({ value, label }))} help="Yalnızca başvurusu olmayan kişi için seç." />}</div>
            <Field name="reason" label="Gerekçe" maxLength={300} help="Geçmişte saklanır ve kişiye gönderilir." /><div><Submit>Değişikliği kaydet</Submit></div>
          </ActionForm>
        </section>
      )}
      {open && people.length > 0 && (
        <section className="card"><details><summary>Etkinlikten ayrılan kişi</summary>
          <ActionForm action={removeParticipantAction}><input type="hidden" name="eventId" value={e.id} /><p className="soft">Kişinin takım ve kamp erişimi hemen kapanır, üstündeki görevler boşa çıkar. Yerine takımsız birini taşıyabilirsin.</p>
            <Field name="userId" label="Kişi" options={people.map((p) => ({ value: p.id, label: p.name }))} /><Field name="reason" label="Gerekçe" maxLength={300} />
            <div><ConfirmButton className="btn bad" title="Etkinlikten çıkaralım mı?" text="Kişinin bu etkinlikteki bütün katılımcı yetkileri hemen kapanır." confirm="Etkinlikten çıkar">Etkinlikten çıkar</ConfirmButton></div></ActionForm></details></section>
      )}

      {(draws.length > 0 || changes.length > 0) && (
        <section className="card stack"><h2>Geçmiş</h2>
          {changes.length > 0 && <div className="stack tight"><h3>Kişi değişiklikleri</h3>{changes.map((c) => <div key={c.id} className="thread"><span><b>{c.user.name}</b>: {c.fromNumber ? `Takım ${c.fromNumber}` : 'takımsız'} → {c.toNumber ? `Takım ${c.toNumber}` : 'takımsız'}</span><span>{c.reason}</span><span className="soft small">{c.actor ? `${c.actor.name}, ` : ''}{dayTime(c.createdAt)}</span></div>)}</div>}
          {draws.length > 0 && <div className="stack tight"><h3>Denemeler</h3>{draws.map((d) => {
            const s = d.settings as { teamCount: number; teamProgrammers: number; teamDesigners: number; gap: number | null }
            return <details key={d.id}><summary className="small">{d.number}. deneme, {METHOD_LABEL[d.method].toLocaleLowerCase('tr')}{s.gap !== null && `, en yüksek ve en düşük takım ortalaması arasında ${points(s.gap)} puan`}</summary><div className="stack tight" style={{ paddingBottom: 16 }}><span className="soft small">{d.createdBy?.name}, {dayTime(d.createdAt)}. {s.teamCount} takım, her birinde {s.teamProgrammers} programcı ve {s.teamDesigners} tasarımcı</span>{(d.result as string[][]).map((ids, i) => <span key={i}><b>Takım {i + 1}:</b> {ids.map((id) => person.get(id)?.name ?? 'Ayrılan kişi').join(', ')}</span>)}</div></details>
          })}</div>}
        </section>
      )}
      {!teams.length && published === false && people.length === 0 && <p className="soft">Katılımını onaylayan kişiler burada görünür.</p>}
    </>
  )
}
