import { CATEGORY_LABEL } from '@/modules/application/schema'
import { dayYear, decimal, fileSize } from './format'

type Props = {
  app: {
    fullName: string | null; studentNo: string | null; phone: string | null; classYear: number | null; gpa: unknown; category: keyof typeof CATEGORY_LABEL | null
    department: { name: string; faculty: { name: string } } | null
    transcript: { id: string; originalName: string; size: number } | null
    transcriptDeletedAt: Date | null; anonymizedAt: Date | null
    answers: { label: string; value: string }[]
  }
}

export function ApplicationSummary({ app }: Props) {
  return (
    <section className="card stack">
      <h2>Başvuru bilgileri</h2>
      {app.anonymizedAt && <p className="notice">Saklama süresi dolduğu için kişisel bilgiler {dayYear(app.anonymizedAt)} tarihinde silindi.</p>}
      <dl className="facts">
        {[
          ['Ad soyad', app.fullName], ['Öğrenci numarası', app.studentNo], ['Telefon', app.phone], ['Fakülte', app.department?.faculty.name], ['Bölüm', app.department?.name],
          ['Sınıf', app.classYear && `${app.classYear}. sınıf`], ['Not ortalaması', app.gpa === null ? null : decimal(app.gpa)], ['Kategori', app.category && CATEGORY_LABEL[app.category]],
        ].filter(([, v]) => v).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
        {app.transcript && <div><dt>Transkript</dt><dd><a href={`/api/dosya/${app.transcript.id}`}>{app.transcript.originalName}</a> ({fileSize(app.transcript.size)})</dd></div>}
        {app.transcriptDeletedAt && !app.anonymizedAt && <div><dt>Transkript</dt><dd>Saklama süresi doldu, {dayYear(app.transcriptDeletedAt)} tarihinde silindi</dd></div>}
      </dl>
      {app.answers.map((a) => (
        <div key={a.label}><p className="soft small">{a.label}</p>{/^https:\/\//.test(a.value) ? <a href={a.value} target="_blank" rel="noopener noreferrer nofollow">{a.value}</a> : <p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{a.value}</p>}</div>
      ))}
    </section>
  )
}
