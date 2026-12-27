import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { chooseFinalAction, removeShotAction, saveGameAction } from '@/modules/game/actions'
import { getSubmission, MAX_SHOTS } from '@/modules/game/games'
import { reviewScore } from '@/modules/jury/score'
import { getTeamResult } from '@/modules/jury/results'
import { myTeam } from '@/modules/jam/teams'
import { Countdown } from '@/ui/countdown'
import { ActionForm, ConfirmButton, Field, Submit } from '@/ui/form'
import { dayTime, fileSize, points } from '@/ui/format'
import { VersionUpload } from '@/ui/game/version-upload'
import { ImageUpload } from '@/ui/jam/image-upload'
import { loadCamp, type CampParams } from '../../../egitim/[eventId]/data'

export const metadata: Metadata = { title: 'Teslim' }

export default async function Submission({ params }: CampParams) {
  const { user, event, role } = await loadCamp((await params).eventId)
  const mine = role === 'join' ? await myTeam(user.id, event.id) : null
  if (!mine) notFound()
  const { team, game, members, deadline, started, open } = await getSubmission(user, mine.id)
  const result = game && (await getTeamResult(game.id))
  if (!started) return <div className="card empty"><h2>Teslim jam başlayınca açılır</h2><p className="soft">{dayTime(event.jamStarts)} tarihinden sonra oyun sayfanızı buradan hazırlarsınız.</p></div>
  const final = game?.versions.find((v) => v.id === game.finalVersionId)
  const duty = (id: string) => game?.credits.find((c) => c.userId === id)?.duty ?? ''
  const todo = [!game && 'Oyun bilgilerini kaydet', game && !game.coverId && 'Kapak görseli yükle', !final && 'İlk sürümü teslim et'].filter(Boolean)
  return (
    <>
      {result && <section className="card stack"><h2>Sonucunuz</h2><div className="row"><span className="tag num">{result.result.rank}. sıra</span><span className="tag num">{points(result.result.score)} puan</span>{result.awards.map((a) => <span className="tag ok" key={a}>{a}</span>)}</div>
        {result.reviews.map((r, i) => <div className="thread" key={i}><h3>{i + 1}. jüri, {points(reviewScore(r.scores, result.criteria))} puan</h3><p className="body">{r.feedback}</p><span className="soft small">{result.criteria.map((c) => `${c.label} ${r.scores.find((s) => s.criterionId === c.id)?.value ?? '-'}/${c.max}`).join(', ')}</span></div>)}</section>}
      <section className="card stack"><div className="row between"><h2>{open ? 'Teslime kalan süre' : 'Teslim süresi doldu'}</h2>{final ? <span className="tag ok">{final.number}. sürüm teslim edildi</span> : <span className="tag warn">Henüz teslim yok</span>}</div>
        {open && <Countdown to={deadline.toISOString()} done="Süre doldu" refresh />}
        {open ? <p className="soft">Son tarih {dayTime(deadline)}. Büyük dosya yüklemek zaman alır, son dakikaya bırakmayın.{team.lateUntil && +deadline === +team.lateUntil && ` Takımınıza ek süre verildi: ${team.lateReason}`}</p> : <p>{final ? `Jüriye ${final.number}. sürüm sunuldu. Oyun sayfası ve sürümler artık değiştirilemez.` : 'Bu takım süresi içinde oyun teslim etmedi. Bir aksilik olduysa organizatöre yazın.'}</p>}
        {open && todo.length > 0 && <p className="notice warn">Sırada: {todo.join(', ')}.</p>}
        {game?.publishedAt && <div><Link className="btn" href={`/oyunlar/${game.slug}`}>Yayındaki sayfayı aç</Link></div>}
      </section>
      <div className="sidecol">
        <section className="card stack"><h2>1. Oyun bilgileri</h2>
          <ActionForm action={saveGameAction}><input type="hidden" name="teamId" value={team.id} />
            <fieldset disabled={!open} className="stack">
              <Field name="title" label="Oyunun adı" maxLength={80} defaultValue={game?.title} />
              <Field name="description" label="Açıklama" rows={5} maxLength={4000} defaultValue={game?.description} />
              <div className="grid2"><Field name="genre" label="Türü" maxLength={60} placeholder="Bulmaca" defaultValue={game?.genre} /><Field name="engine" label="Oyun motoru" maxLength={60} placeholder="Unity, Godot…" defaultValue={game?.engine} /></div>
              <Field name="technologies" label="Teknolojiler" optional maxLength={600} help="Virgülle ayırın." defaultValue={game?.technologies.join(', ')} />
              <Field name="instructions" label="Nasıl oynanır?" rows={3} maxLength={2000} defaultValue={game?.instructions} />
              <Field name="videoUrl" label="Tanıtım videosu" optional type="url" placeholder="YouTube veya Vimeo bağlantısı" defaultValue={game?.videoUrl ?? ''} />
              <Field name="repoUrl" label="Kaynak kodu" optional type="url" placeholder="https://github.com/hesap/depo" defaultValue={(game ? game.repoUrl : team.repoUrl) ?? ''} />
              <h3>Kim ne yaptı?</h3>
              {members.map((m) => <Field key={m.id} name={`gorev_${m.id}`} label={m.name} maxLength={120} placeholder="Programlama, bölüm tasarımı…" defaultValue={duty(m.id)} />)}
              {open && <div><Submit>Bilgileri kaydet</Submit></div>}
            </fieldset>
          </ActionForm>
        </section>
        <div className="stack wide">
          <section className="card stack"><h2>2. Görseller</h2>
            {!game ? <p className="soft">Önce oyun bilgilerini kaydedin.</p> : <>
              {game.coverId ? <img className="shot" src={`/api/oyun-gorseli/${game.coverId}`} alt="Oyunun kapağı" /> : <p className="soft">Kapak, oyun galerisinde görünür. Yatay bir görsel seçin.</p>}
              {open && <ImageUpload target="cover" id={team.id} label={game.coverId ? 'Kapağı değiştir' : 'Kapak yükle'} />}
              <h3>Ekran görüntüleri <span className="soft num">{game.shots.length} / {MAX_SHOTS}</span></h3>
              {game.shots.length > 0 && <div className="shots small">{game.shots.map((s, i) => <div key={s.id} className="stack tight"><img src={`/api/oyun-gorseli/${s.fileId}`} alt={`${i + 1}. ekran görüntüsü`} />{open && <ActionForm action={removeShotAction}><input type="hidden" name="shotId" value={s.id} /><Submit className="btn ghost sm" aria-label={`${i + 1}. ekran görüntüsünü kaldır`}>Kaldır</Submit></ActionForm>}</div>)}</div>}
              {open && game.shots.length < MAX_SHOTS && <ImageUpload target="shot" id={team.id} label="Ekran görüntüsü ekle" />}
            </>}
          </section>
          <section className="card stack"><h2>3. Sürüm teslimi</h2>
            {open && (game?.coverId ? <VersionUpload key={game.versions.length} teamId={team.id} first={!game.versions.length} /> : <p className="soft">Bilgileri kaydedip kapak yükleyince açılır.</p>)}
            {game?.versions.map((v) => (
              <div className="thread" key={v.id}><div className="row between"><h3>{v.number}. sürüm</h3>{v.id === game.finalVersionId && <span className="tag ok">Jüriye gidecek</span>}</div>
                <span className="soft small">{v.submittedBy.name}, {dayTime(v.submittedAt)}</span><p className="body">{v.notes}</p>
                <div className="row">{v.file && <a href={`/api/oyun-surumu/${v.id}`}>ZIP indir ({fileSize(v.file.size)})</a>}{v.downloadUrl && <a href={v.downloadUrl} rel="noopener noreferrer nofollow" target="_blank">Bağlantıyı aç</a>}{v.playable && <span className="tag">Tarayıcıda oynanır</span>}</div>
                {open && v.id !== game.finalVersionId && <ActionForm action={chooseFinalAction}><input type="hidden" name="versionId" value={v.id} /><ConfirmButton className="btn ghost sm" title={`Jüriye ${v.number}. sürüm mü gitsin?`} text="Son tarihe kadar seçimi yeniden değiştirebilirsiniz." confirm="Bu sürümü seç">Jüriye bunu gönder</ConfirmButton></ActionForm>}
              </div>
            ))}
          </section>
        </div>
      </div>
    </>
  )
}
