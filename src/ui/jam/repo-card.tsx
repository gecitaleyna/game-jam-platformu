import { repoSummary } from '@/modules/application/github'
import { githubRepo } from '@/modules/jam/schema'
import { dayYear } from '../format'

export async function RepoCard({ url }: { url: string }) {
  const parts = githubRepo(url)
  if (!parts) return null
  const r = await repoSummary(parts)
  return (
    <div className="stack tight">
      <a href={url} target="_blank" rel="noopener noreferrer nofollow">{parts.owner}/{parts.repo}</a>
      {!r.ok ? <p className="soft small">{r.reason === 'yok' ? 'Bu depo bulunamadı ya da özel. Bağlantı yine de kayıtlı.' : 'GitHub’a şu anda ulaşılamıyor. Bağlantı yine de kayıtlı.'}</p> : (
        r.commits.length ? <ul className="commits">{r.commits.map((c) => <li key={c.sha}><span>{c.message}</span><span className="soft small">{c.author}{c.at && `, ${dayYear(c.at)}`}</span></li>)}</ul> : <p className="soft small">Depoda henüz commit yok.</p>
      )}
    </div>
  )
}
