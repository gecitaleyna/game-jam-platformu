import { z } from 'zod'

const userSchema = z.object({ login: z.string(), public_repos: z.number(), followers: z.number(), created_at: z.string() })
const reposSchema = z.array(z.object({ name: z.string(), language: z.string().nullable(), stargazers_count: z.number(), fork: z.boolean(), pushed_at: z.string().nullable() }))

export type GithubSummary =
  | { ok: true; login: string; repos: number; followers: number; since: number; languages: string[]; recent: { name: string; language: string | null; pushedAt: Date | null }[] }
  | { ok: false; reason: 'yok' | 'ulasilamadi' }

/** Yalnızca github.com/<kullanıcı> kabul edilir; istek her zaman api.github.com'a gider (SSRF önlemi). */
export function githubLogin(url: string) {
  try {
    const { hostname, pathname } = new URL(url)
    const login = pathname.split('/')[1] ?? ''
    return /^(www\.)?github\.com$/.test(hostname) && /^[a-z\d](?:[a-z\d]|-(?=[a-z\d])){0,38}$/i.test(login) ? login : null
  } catch {
    return null
  }
}

/** GitHub yavaşlar veya kapanırsa sayfa çalışmaya devam eder; yalnızca bu bölüm "ulaşılamadı" der. */
export async function githubSummary(login: string, request: typeof fetch = fetch): Promise<GithubSummary> {
  const get = (path: string) =>
    request(`https://api.github.com/users/${login}${path}`, {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'game-jam-platform' }, signal: AbortSignal.timeout(3500), next: { revalidate: 3600 },
    } as RequestInit)
  try {
    const [user, repos] = await Promise.all([get(''), get('/repos?sort=pushed&per_page=30')])
    if (user.status === 404) return { ok: false, reason: 'yok' }
    if (!user.ok || !repos.ok) return { ok: false, reason: 'ulasilamadi' }
    const u = userSchema.parse(await user.json())
    const own = reposSchema.parse(await repos.json()).filter((r) => !r.fork)
    const counts = new Map<string, number>()
    for (const r of own) if (r.language) counts.set(r.language, (counts.get(r.language) ?? 0) + 1)
    return {
      ok: true, login: u.login, repos: u.public_repos, followers: u.followers, since: new Date(u.created_at).getFullYear(),
      languages: [...counts].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([l]) => l),
      recent: own.slice(0, 3).map((r) => ({ name: r.name, language: r.language, pushedAt: r.pushed_at ? new Date(r.pushed_at) : null })),
    }
  } catch {
    return { ok: false, reason: 'ulasilamadi' }
  }
}

const repoSchema = z.object({ full_name: z.string(), language: z.string().nullable(), open_issues_count: z.number(), default_branch: z.string(), pushed_at: z.string().nullable() })
const commitsSchema = z.array(z.object({ sha: z.string(), commit: z.object({ message: z.string(), author: z.object({ name: z.string(), date: z.string() }).nullable() }) }))
export type RepoSummary =
  | { ok: true; name: string; language: string | null; branch: string; commits: { sha: string; message: string; author: string; at: Date | null }[] }
  | { ok: false; reason: 'yok' | 'ulasilamadi' }

/** Takım deposunun son hareketleri. Özel depo da "yok" görünür; GitHub kapalıysa sayfa yine açılır. */
export async function repoSummary({ owner, repo }: { owner: string; repo: string }, request: typeof fetch = fetch): Promise<RepoSummary> {
  const get = (path: string) =>
    request(`https://api.github.com/repos/${owner}/${encodeURIComponent(repo)}${path}`, {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'game-jam-platform' }, signal: AbortSignal.timeout(3500), next: { revalidate: 300 },
    } as RequestInit)
  try {
    const [info, log] = await Promise.all([get(''), get('/commits?per_page=5')])
    if (info.status === 404) return { ok: false, reason: 'yok' }
    if (!info.ok) return { ok: false, reason: 'ulasilamadi' }
    const r = repoSchema.parse(await info.json())
    // Boş depo commit listesinde 409 döndürür.
    const commits = log.ok ? commitsSchema.parse(await log.json()) : []
    return { ok: true, name: r.full_name, language: r.language, branch: r.default_branch, commits: commits.map((c) => ({ sha: c.sha.slice(0, 7), message: c.commit.message.split('\n')[0]!.slice(0, 120), author: c.commit.author?.name ?? '', at: c.commit.author ? new Date(c.commit.author.date) : null })) }
  } catch {
    return { ok: false, reason: 'ulasilamadi' }
  }
}
