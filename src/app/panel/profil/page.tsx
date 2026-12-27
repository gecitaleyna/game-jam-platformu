import type { Metadata } from 'next'
import { profileAction, revokeOthersAction, revokeSessionAction } from '@/modules/auth/actions'
import { listSessions } from '@/modules/auth/service'
import { eraseAccountAction, taggableAction } from '@/modules/privacy/actions'
import { eraseBlocker } from '@/modules/privacy/erase'
import { db } from '@/server/db'
import { currentSession, requirePageUser } from '@/server/session'
import { ActionForm, Check, ConfirmButton, Field, KeepAfterReset, Submit } from '@/ui/form'
import { dayTime } from '@/ui/format'
import { PasswordForm } from '@/ui/password-form'

export const metadata: Metadata = { title: 'Profil ve güvenlik' }

function device(agent: string | null) {
  const browser = agent?.match(/(Edg|Firefox|Chrome|Safari)\//)?.[1]?.replace('Edg', 'Edge') ?? 'Bilinmeyen tarayıcı'
  const system = agent?.match(/Windows|Android|iPhone|iPad|Mac OS|Linux/)?.[0] ?? ''
  return [browser, system].filter(Boolean).join(', ')
}

export default async function Profile() {
  const user = await requirePageUser()
  const [current, sessions, blocker, { taggable }] = await Promise.all([currentSession(), listSessions(user.id), eraseBlocker(user.id), db.user.findUniqueOrThrow({ where: { id: user.id }, select: { taggable: true } })])
  return (
    <>
      <h1>Profil ve güvenlik</h1>
      <div className="grid2" style={{ alignItems: 'start' }}>
        <section className="card stack"><h2>Profil</h2><ActionForm action={profileAction}><Field name="name" label="Ad soyad" defaultValue={user.name} autoComplete="name" /><p className="soft">{user.email}</p><div><Submit className="btn leaf">Kaydet</Submit></div></ActionForm></section>
        <section className="card stack"><h2>Parola</h2><PasswordForm /></section>
      </div>
      <section className="card stack"><h2>Açık oturumlar</h2>
        {sessions.map((s) => (
          <ActionForm key={s.id} action={revokeSessionAction}><input type="hidden" name="id" value={s.id} /><div className="row between"><span><b>{device(s.userAgent)}</b><br /><span className="soft small">Son etkinlik {dayTime(s.lastSeenAt)}</span></span>{s.id === current?.id ? <span className="tag ok">Bu cihaz</span> : <Submit className="btn ghost sm">Oturumu kapat</Submit>}</div></ActionForm>
        ))}
        {sessions.length > 1 && <ActionForm action={revokeOthersAction}><div><Submit className="btn ghost sm">Diğer bütün oturumları kapat</Submit></div></ActionForm>}
      </section>
      <section className="card stack"><h2>Verilerin</h2>
        <p>Hangi bilgini neden sakladığımızı <a href="/kvkk">aydınlatma metninde</a> bulursun.</p>
        <ActionForm action={taggableAction}><KeepAfterReset><Check name="taggable" label="Etkinliktekiler beni paylaşımlarda etiketleyebilsin" defaultChecked={taggable} /></KeepAfterReset><div className="row"><Submit className="btn leaf sm">Kaydet</Submit><a className="btn ghost sm" href="/api/verilerim" download>Verilerimi indir</a></div></ActionForm>
        <details><summary>Hesabımı sil</summary>
          <div className="stack" style={{ paddingBottom: 16 }}>
            {blocker ? <p className="notice warn">{blocker}</p> : <>
              <p>Adın, başvuru bilgilerin, transkriptin, paylaşımların ve yorumların silinir. Belgelerin iptal edilir ve oturumların kapanır. Takımının oyunu ve etkinliğin sayıları kalır, ama sana bağlanamaz.</p>
              <ActionForm action={eraseAccountAction}><Field name="parola" label="Parolan" type="password" autoComplete="current-password" /><div><ConfirmButton className="btn bad" title="Hesabını silelim mi?" text="Bu işlem geri alınamaz. Verilerinin bir kopyasını istiyorsan önce indir." confirm="Hesabımı sil">Hesabımı sil</ConfirmButton></div></ActionForm>
            </>}
          </div>
        </details>
      </section>
    </>
  )
}
