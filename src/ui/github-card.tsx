import { githubSummary } from '@/modules/application/github'
import { dayYear } from './format'

export async function GithubCard({ login }: { login: string }) {
  const g = await githubSummary(login)
  return (
    <section className="card stack"><h2>GitHub</h2>
      {!g.ok ? <p className="soft">{g.reason === 'yok' ? `“${login}” adında bir GitHub hesabı bulunamadı.` : 'GitHub’a şu anda ulaşılamıyor. Başvurunun geri kalanını değerlendirebilirsin.'}</p> : (
        <>
          <dl className="facts"><div><dt>Hesap</dt><dd><a href={`https://github.com/${g.login}`} target="_blank" rel="noopener noreferrer nofollow">{g.login}</a></dd></div><div><dt>Açık depo</dt><dd className="num">{g.repos}</dd></div><div><dt>Üyelik</dt><dd className="num">{g.since} yılından beri</dd></div><div><dt>Diller</dt><dd>{g.languages.join(', ') || 'Belirsiz'}</dd></div></dl>
          {g.recent.length > 0 && <div className="stack tight"><b>Son çalıştığı depolar</b>{g.recent.map((r) => <div key={r.name} className="row between"><span style={{ overflowWrap: 'anywhere' }}>{r.name}{r.language && <span className="soft"> {r.language}</span>}</span><span className="soft">{r.pushedAt && dayYear(r.pushedAt)}</span></div>)}</div>}
        </>
      )}
    </section>
  )
}
