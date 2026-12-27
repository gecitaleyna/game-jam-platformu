import Link from 'next/link'
import { listOwnApplications } from '@/modules/application/service'
import { STATUS_LABEL } from '@/modules/application/schema'
import { INVITE_LABEL, OUTCOME_LABEL } from '@/modules/selection/schema'
import { liveStatus } from '@/modules/selection/service'
import { getFeaturedEvent, isApplicationOpen, phaseLabel } from '@/modules/event/service'
import { db } from '@/server/db'
import { eventScope, ROLE_LABEL } from '@/server/permissions'
import { requirePageUser, type Viewer } from '@/server/session'
import { GardenView } from '@/ui/art'
import { getMyInputs, inputsDueAt, inputsOpen } from '@/modules/jam/inputs'
import { myTeam } from '@/modules/jam/teams'
import { myAnnouncements } from '@/modules/notify/announcements'
import { listMyTasks } from '@/modules/logistics/tasks'
import { countModeration } from '@/modules/social/moderation'
import { Countdown } from '@/ui/countdown'
import { dayTime } from '@/ui/format'
import { TeamMark } from '@/ui/jam/team-flower'

export default async function Overview() {
  const user = await requirePageUser()
  const scope = eventScope(user.roles, 'application:read')
  const first = user.name.split(' ')[0]
  const applicant = !user.roles.length || user.roles.some((r) => r.role === 'PARTICIPANT')
  return (
    <>
      <section className="scene"><GardenView /><div><h1>Merhaba {first}</h1>{scope === 'all' || scope.length ? <p>Bahçede bugün neler olduğuna bak.</p> : <p>{applicant ? 'Başvurunun durumunu ve sıradaki adımı burada bulursun.' : 'Görevlerin ve sıradaki adımın burada.'}</p>}</div></section>
      <News user={user} />
      <MyTasks userId={user.id} />
      <CurrentJams user={user} />
      <NextTrainings user={user} />
      {scope === 'all' || scope.length ? <Staff scope={scope} /> : applicant && <Applicant userId={user.id} />}
      {user.roles.length > 0 && <RoleList userId={user.id} />}
    </>
  )
}

/** Okunmamış son duyurular. Okununca buradan kalkar, Duyurular sayfasında kalır. */
async function News({ user }: { user: Viewer }) {
  const list = (await myAnnouncements(user, 10)).filter((a) => a.notifications.some((n) => !n.readAt)).slice(0, 2)
  if (!list.length) return null
  return <section className="card stack"><div className="row between"><h2>Yeni duyurular</h2><Link href="/panel/duyurular">Bütün duyurular</Link></div>{list.map((a) => <article key={a.id} className="thread"><h3>{a.title}</h3><p className="body">{a.body.length > 220 ? `${a.body.slice(0, 220)}…` : a.body}</p><span className="soft small">{a.event.name}, {dayTime(a.publishAt)}</span></article>)}</section>
}

/** Organizatörün üstündeki açık görevler. */
async function MyTasks({ userId }: { userId: string }) {
  const list = await listMyTasks(userId)
  if (!list.length) return null
  const now = new Date()
  return <section className="card stack"><h2>Görevlerin</h2>{list.map((t) => <div key={t.id} className="row between"><span><Link href={`/panel/etkinlikler/${t.event.id}/gorevler`}><b>{t.title}</b></Link><br /><span className="soft small">{t.event.name}</span></span>{t.dueAt && <span className={`tag ${t.dueAt < now ? 'bad' : ''}`}>{t.dueAt < now ? 'Gecikti: ' : ''}{dayTime(t.dueAt)}</span>}</div>)}</section>
}

/** Katılımcının sıradaki jam adımı: eksik girdi, takım ve geri sayım. */
async function CurrentJams({ user }: { user: Viewer }) {
  const ids = user.roles.flatMap((r) => (r.role === 'PARTICIPANT' && r.eventId ? [r.eventId] : []))
  if (!ids.length) return null
  const now = new Date()
  const events = await db.event.findMany({ where: { id: { in: ids }, status: 'PUBLISHED', campStarts: { lte: now }, jamEnds: { gt: now } }, orderBy: { jamStarts: 'asc' } })
  return Promise.all(events.map(async (e) => {
    const [team, mine] = await Promise.all([myTeam(user.id, e.id), getMyInputs(user, e.id)])
    const missing = mine!.types.reduce((n, t) => n + t.count, 0) - mine!.entries.length
    const running = e.jamStarts <= now
    return (
      <section className="card stack" key={e.id}><div className="row between"><h2>{running ? 'Jam sürüyor' : 'Jam yaklaşıyor'}: {e.name}</h2>{team && <span className="row"><TeamMark team={team} size={36} /><b>{team.name}</b></span>}</div>
        <Countdown to={(running ? e.jamEnds : e.jamStarts).toISOString()} done={running ? 'Süre doldu' : 'Başladı'} refresh />
        {missing > 0 && inputsOpen(e) && <p className="notice warn">{missing} yaratıcı girdin eksik. Son tarih {dayTime(inputsDueAt(e))}.</p>}
        <div className="row">{team && <Link className="btn" href={`/panel/jam/${e.id}/takim/${team.id}`}>Çalışma alanını aç</Link>}{missing > 0 && inputsOpen(e) && <Link className="btn" href={`/panel/jam/${e.id}/girdiler`}>Girdilerini tamamla</Link>}<Link className="btn ghost" href={`/panel/jam/${e.id}`}>Tema ve kurallar</Link></div>
      </section>
    )
  }))
}

/** Eğitmen kendi derslerini, katılımcı kampın programını görür. */
async function NextTrainings({ user }: { user: Viewer }) {
  const joined = user.roles.flatMap((r) => (r.role === 'PARTICIPANT' && r.eventId ? [r.eventId] : []))
  const teaching = user.roles.flatMap((r) => ((r.role === 'INSTRUCTOR' || r.role === 'ASSISTANT') && r.eventId ? [r.eventId] : []))
  if (!joined.length && !teaching.length) return null
  const list = await db.training.findMany({
    where: { status: 'PLANNED', endsAt: { gt: new Date() }, event: { status: 'PUBLISHED' }, OR: [{ eventId: { in: joined } }, { eventId: { in: teaching }, staff: { some: { userId: user.id } } }] },
    orderBy: { startsAt: 'asc' }, take: 3, include: { event: { select: { name: true } } },
  })
  if (!list.length) return null
  return (
    <section className="card stack"><div className="row between"><h2>Sıradaki eğitimler</h2><Link href="/panel/egitim">Bütün program</Link></div>
      {list.map((t) => <div key={t.id} className="row between"><span><Link href={`/panel/egitim/${t.eventId}/${t.id}`}><b>{t.title}</b></Link><br /><span className="soft small">{dayTime(t.startsAt)}, {t.location}</span></span>{t.startsAt <= new Date() && <span className="tag ok">Şu anda</span>}</div>)}
    </section>
  )
}

async function Applicant({ userId }: { userId: string }) {
  const [featured, apps] = await Promise.all([getFeaturedEvent(), listOwnApplications(userId)])
  // Yanıt bekleyen davet en üstte dursun
  const waiting = (a: (typeof apps)[number]) => Number(!!a.event.selectionPublishedAt && !!a.invitation && liveStatus(a.invitation) === 'PENDING')
  apps.sort((a, b) => waiting(b) - waiting(a))
  const fresh = featured && !apps.some((a) => a.eventId === featured.id) ? featured : null
  if (!fresh && !apps.length) return <div className="card empty"><h2>Şu anda açık etkinlik yok</h2><Link href="/etkinlikler">Etkinliklere bak</Link></div>
  return (
    <>
      {apps.map((a) => {
        const invite = a.invitation && liveStatus(a.invitation)
        const [label, tone] = !a.event.selectionPublishedAt || !a.selection ? [STATUS_LABEL[a.status], a.status === 'SUBMITTED' ? 'ok' : 'warn'] : invite ? [INVITE_LABEL[invite], invite === 'ACCEPTED' ? 'ok' : invite === 'PENDING' ? 'warn' : ''] : [OUTCOME_LABEL[a.selection.outcome], '']
        return (
          <section className="card stack" key={a.id}>
            <div className="row between"><h2>{a.event.name}</h2><span className={`tag ${tone}`}>{label}</span></div>
            {invite === 'PENDING' && <p className="notice ok">Kabul edildin! {dayTime(a.invitation!.expiresAt)} tarihine kadar katılımını onayla.</p>}
            <dl className="facts"><div><dt>Aşama</dt><dd>{phaseLabel(a.event)}</dd></div>{a.submittedAt ? <div><dt>Gönderim</dt><dd>{dayTime(a.submittedAt)}</dd></div> : <div><dt>Son başvuru</dt><dd>{dayTime(a.event.applicationCloses)}</dd></div>}</dl>
            <div className="row"><Link className="btn" href={`/panel/basvurum?etkinlik=${a.eventId}`}>{invite === 'PENDING' ? 'Daveti yanıtla' : a.status === 'DRAFT' && isApplicationOpen(a.event) ? 'Taslağa devam et' : a.status === 'CORRECTION' ? 'Başvurunu düzelt' : 'Başvurunu gör'}</Link><Link className="btn ghost" href={`/etkinlik/${a.event.slug}`}>Tarihler ve kurallar</Link></div>
          </section>
        )
      })}
      {fresh && (
        <section className="card stack">
          <div className="row between"><h2>{fresh.name}</h2><span className="tag">{phaseLabel(fresh)}</span></div>
          <div className="row">{isApplicationOpen(fresh) && <Link className="btn" href={`/panel/basvurum?etkinlik=${fresh.id}`}>Başvuruya başla</Link>}<Link className="btn ghost" href={`/etkinlik/${fresh.slug}`}>Tarihler ve kurallar</Link></div>
        </section>
      )}
    </>
  )
}

async function Staff({ scope }: { scope: 'all' | string[] }) {
  const events = await db.event.findMany({
    where: { ...(scope === 'all' ? {} : { id: { in: scope } }), status: { not: 'ARCHIVED' } },
    orderBy: { applicationOpens: 'desc' }, take: 6,
  })
  const counts = await db.application.groupBy({ by: ['eventId', 'category'], where: { eventId: { in: events.map((e) => e.id) }, status: { not: 'DRAFT' } }, _count: true })
  const waiting = await db.correctionRequest.findMany({ where: { status: 'PENDING', application: { eventId: { in: events.map((e) => e.id) } } }, select: { application: { select: { eventId: true } } } })
  const flagged = new Map(await Promise.all(events.map(async (e) => [e.id, await countModeration(e.id)] as const)))
  const count = (eventId: string, category: string) => counts.find((c) => c.eventId === eventId && c.category === category)?._count ?? 0
  return (
    <div className="grid2">
      {events.map((e) => {
        const requests = waiting.filter((w) => w.application.eventId === e.id).length
        return (
          <section className="card stack" key={e.id}>
            <div className="row between"><h2>{e.name}</h2><span className="tag">{e.status === 'DRAFT' ? 'Taslak' : phaseLabel(e)}</span></div>
            {([['Programcı', 'PROGRAMMER', e.programmerQuota], ['Tasarımcı', 'DESIGNER', e.designerQuota]] as const).map(([label, key, quota]) => (
              <div key={key} className="row between"><span>{label}</span><b className="num">{count(e.id, key)} başvuru, {quota} yer</b></div>
            ))}
            {requests > 0 && <p className="notice warn">{requests} düzeltme talebi karar bekliyor.</p>}
            {flagged.get(e.id)! > 0 && <p className="notice warn"><Link href={`/panel/etkinlikler/${e.id}/paylasimlar`}>{flagged.get(e.id)} paylaşım karar bekliyor</Link></p>}
            <div className="row"><Link className="btn ghost sm" href={`/panel/basvurular?etkinlik=${e.id}${requests ? '&talep=1' : ''}`}>{requests ? 'Taleplere bak' : 'Başvuruları aç'}</Link>{e.status !== 'DRAFT' && <Link className="btn ghost sm" href={`/panel/secim/${e.id}`}>Aday seçimi</Link>}</div>
          </section>
        )
      })}
    </div>
  )
}

async function RoleList({ userId }: { userId: string }) {
  const roles = await db.roleAssignment.findMany({ where: { userId }, include: { event: { select: { name: true } } }, orderBy: { createdAt: 'asc' } })
  return <section className="card stack tight"><h2>Rollerin</h2>{roles.map((r) => <div key={r.id} className="row between"><span>{r.event?.name ?? 'Bütün sistem'}</span><span className="tag">{ROLE_LABEL[r.role]}</span></div>)}</section>
}
