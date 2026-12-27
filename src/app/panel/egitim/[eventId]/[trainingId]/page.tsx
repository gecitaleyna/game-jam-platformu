import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { z } from 'zod'
import { addMaterialAction, answerAction, askAction, rateAction, removeMaterialAction, removeQuestionAction } from '@/modules/camp/actions'
import { ATTENDANCE_LABEL, ATTENDANCE_TONE, MATERIAL_LABEL, TEACHING_LABEL } from '@/modules/camp/schema'
import { getTraining } from '@/modules/camp/training'
import { MaterialUpload } from '@/ui/camp/material-upload'
import { ActionForm, ConfirmButton, Field, Submit } from '@/ui/form'
import { dayTime, dayYear, duration, fileSize, points, time, weekday } from '@/ui/format'
import { loadCamp, type TrainingParams } from '../data'

export const metadata: Metadata = { title: 'Eğitim' }

export default async function TrainingPage({ params }: TrainingParams) {
  const { eventId, trainingId } = await params
  const { user, event } = await loadCamp(eventId)
  const t = z.uuid().safeParse(trainingId).success ? await getTraining(user, event.id, trainingId) : null
  if (!t) notFound()
  const base = `/panel/egitim/${event.id}`
  const open = event.status !== 'ARCHIVED'
  const attended = t.mine?.status === 'PRESENT' || t.mine?.status === 'LATE'
  const id = <input type="hidden" name="trainingId" value={t.id} />
  return (
    <>
      <div className="stack tight">
        <Link href={base}>Programa dön</Link>
        <div className="row between">
          <div className="row"><h2 style={{ fontSize: 28 }}>{t.title}</h2>{t.status === 'CANCELLED' ? <span className="tag bad">İptal edildi</span> : !t.mandatory && <span className="tag">İsteğe bağlı</span>}{t.mine && <span className={`tag ${ATTENDANCE_TONE[t.mine.status]}`}>{ATTENDANCE_LABEL[t.mine.status]}</span>}</div>
          <div className="row">
            {t.runs && t.status === 'PLANNED' && <Link className="btn" href={`${base}/${t.id}/yoklama`}>Yoklama</Link>}
            {t.role === 'manage' && open && <Link className="btn ghost" href={`${base}/${t.id}/duzenle`}>Düzenle</Link>}
          </div>
        </div>
      </div>
      <div className="sidecol">
        <div className="stack wide">
          <section className="card stack">
            <p className="body">{t.description}</p>
            <dl className="facts">
              <div><dt>Gün</dt><dd>{dayYear(t.startsAt)}, {weekday(t.startsAt)}</dd></div>
              <div><dt>Saat</dt><dd className="num">{time(t.startsAt)}–{time(t.endsAt)}</dd></div>
              <div><dt>Süre</dt><dd>{duration(Math.round((+t.endsAt - +t.startsAt) / 60_000))}</dd></div>
              <div><dt>Yer</dt><dd>{t.location}</dd></div>
            </dl>
          </section>
          <section className="card stack"><h2>Sorular</h2>
            {open && !t.runs && <ActionForm action={askAction}>{id}<Field name="body" label="Eğitmene sor" rows={3} maxLength={1000} /><div><Submit className="btn leaf sm">Soruyu gönder</Submit></div></ActionForm>}
            {t.questions.length === 0 && <p className="soft">Henüz soru yok.</p>}
            {t.questions.map((q) => (
              <article key={q.id} className="item">
                <div className="row between"><span className="small"><b>{q.author.name}</b> <span className="soft">{dayTime(q.createdAt)}</span></span>
                  {open && (t.runs || (q.authorId === user.id && !q.answers.length)) && <ActionForm action={removeQuestionAction}><input type="hidden" name="questionId" value={q.id} /><ConfirmButton className="btn ghost sm" title="Soruyu silelim mi?" text="Soru ve yanıtları kalıcı olarak silinir." confirm="Soruyu sil">Sil</ConfirmButton></ActionForm>}
                </div>
                <p className="body">{q.body}</p>
                {q.answers.map((a) => <div key={a.id} className="thread"><span className="small"><b>{a.author.name}</b> <span className="soft">{dayTime(a.createdAt)}</span></span><p className="body">{a.body}</p></div>)}
                {open && t.runs && <ActionForm action={answerAction}><input type="hidden" name="questionId" value={q.id} /><Field name="body" label={q.answers.length ? 'Yanıta ekle' : 'Yanıtla'} rows={2} maxLength={2000} /><div><Submit className="btn leaf sm">Yanıtı gönder</Submit></div></ActionForm>}
              </article>
            ))}
          </section>
        </div>
        <div className="stack wide">
          <section className="card stack"><h2>Eğitmenler</h2>
            {t.staff.length === 0 && <p className="soft">Henüz eğitmen atanmadı.</p>}
            {t.staff.map((s) => <div key={s.id} className="row between"><b>{s.user.name}</b><span className="soft small">{TEACHING_LABEL[s.role]}</span></div>)}
          </section>
          <section className="card stack"><h2>Materyaller</h2>
            {t.materials.length === 0 && <p className="soft">Henüz materyal yok.</p>}
            {t.materials.map((m) => (
              <div key={m.id} className="stack tight">
                <div className="row between"><b>{m.title}</b><span className="tag">{MATERIAL_LABEL[m.kind]}</span></div>
                {m.kind === 'NOTE' ? <p className="body">{m.content}</p> : m.file ? <a href={`/api/dosya/${m.file.id}`}>{m.file.originalName} ({fileSize(m.file.size)})</a> : <a href={m.content!} target="_blank" rel="noopener noreferrer nofollow" style={{ overflowWrap: 'anywhere' }}>{m.content}</a>}
                {t.runs && open && <ActionForm action={removeMaterialAction}><input type="hidden" name="materialId" value={m.id} /><div><ConfirmButton className="btn ghost sm" title="Materyali kaldıralım mı?" text={`“${m.title}” katılımcılara kapanır.`} confirm="Kaldır">Kaldır</ConfirmButton></div></ActionForm>}
              </div>
            ))}
          </section>
          {t.runs && open && (
            <section className="card stack"><h2>Materyal ekle</h2>
              <MaterialUpload trainingId={t.id} />
              <details><summary>Not veya bağlantı ekle</summary>
                <ActionForm action={addMaterialAction} style={{ paddingBottom: 18 }}>{id}
                  <Field name="kind" label="Tür" options={(['LINK', 'VIDEO', 'CODE', 'NOTE'] as const).map((value) => ({ value, label: MATERIAL_LABEL[value] }))} />
                  <Field name="title" label="Başlık" maxLength={120} />
                  <Field name="content" label="Adres veya not" rows={3} help="Bağlantı, video ve kaynak kodu için https:// ile başlayan adres." />
                  <div><Submit className="btn leaf sm">Ekle</Submit></div>
                </ActionForm>
              </details>
            </section>
          )}
          {t.runs && (
            <section className="card stack"><h2>Değerlendirmeler</h2>
              {t.rating ? <><p><b className="num" style={{ fontSize: 28 }}>{points(t.rating.average)}</b> / 5, {t.rating.count} kişi</p>{t.rating.comments.map((c, i) => <p key={i} className="thread body">{c}</p>)}</> : <p className="soft">Henüz değerlendirme yok. Yorumlar isimsiz görünür.</p>}
            </section>
          )}
          {attended && open && t.endsAt < new Date() && (
            <section className="card stack"><h2>Eğitim nasıldı?</h2>
              <ActionForm action={rateAction}>{id}
                <Field name="score" label="Puanın" defaultValue={t.myRating ? String(t.myRating.score) : ''} options={['Çok iyi', 'İyi', 'Orta', 'Zayıf', 'Çok zayıf'].map((label, i) => ({ value: String(5 - i), label: `${5 - i}, ${label.toLocaleLowerCase('tr')}` }))} />
                <Field name="comment" label="Yorumun" optional rows={3} defaultValue={t.myRating?.comment ?? ''} help="Eğitmen yorumunu adın olmadan görür." />
                <div><Submit className="btn leaf sm">{t.myRating ? 'Güncelle' : 'Değerlendir'}</Submit></div>
              </ActionForm>
            </section>
          )}
        </div>
      </div>
    </>
  )
}
