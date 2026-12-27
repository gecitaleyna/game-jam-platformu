/** docs/veri-modeli.md dosyasını prisma/schema.prisma'dan üretir: npm run er */
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'

const GROUPS: [string, string, string[]][] = [
  ['Kimlik ve yetki', 'Rol, kişiye etkinlik bazında verilir. Tarayıcıdaki oturum ve bağlantı belirteçlerinin yalnızca özeti saklanır.', ['User', 'RoleAssignment', 'Session', 'AuthToken', 'AuditLog', 'RateLimit']],
  ['Etkinlik ve başvuru', 'Başvuru alanları satırdır; yeni soru eklemek şema değişikliği istemez. Her gönderimin değişmez kopyası revizyon tablosunda kalır.', ['Event', 'Faq', 'Faculty', 'Department', 'FormField', 'Application', 'ApplicationAnswer', 'ApplicationRevision', 'CorrectionRequest']],
  ['Değerlendirme ve seçim', 'Puanlar organizatör başına ayrıdır. Liste kaydı, karar anındaki puanı ve sırayı kopyalar.', ['Application', 'Criterion', 'Review', 'ReviewScore', 'Selection', 'Invitation']],
  ['Eğitim, yoklama ve hakediş', 'Onaylanan hakediş, o anki tarifeyi kendi satırına kopyalar; tarife sonradan değişse de tutar değişmez.', ['Training', 'TrainingStaff', 'TrainingMaterial', 'TrainingQuestion', 'TrainingAnswer', 'TrainingRating', 'Attendance', 'AttendanceChange', 'AttendanceCode', 'PayRate', 'Earning', 'EarningCorrection']],
  ['Takım ve jam', 'Yarışma teması ayrı tablodadır; etkinliği okuyan hiçbir sorgu onu yanlışlıkla getiremez.', ['InputType', 'InputEntry', 'Team', 'TeamMember', 'TeamDraw', 'TeamChange', 'JamTheme', 'JamExtension', 'TeamTask', 'Devlog', 'SupportRequest', 'SupportMessage']],
  ['Oyun teslimi, jüri ve oylar', 'Her teslim ayrı satırdır ve değişmez. Kesinleşen sonuç, canlı puanlardan ayrı durur.', ['Team', 'Game', 'GameShot', 'GameCredit', 'GameVersion', 'GameAsset', 'JuryCriterion', 'JuryReview', 'JuryScore', 'Vote', 'GameResult', 'Award', 'AwardWinner']],
  ['İletişim ve paylaşım', 'E-posta, onu doğuran işlemle aynı anda kuyruğa yazılır; dedupeKey ikinci kez oluşmasını engeller.', ['Announcement', 'Notification', 'MailTemplate', 'EmailOutbox', 'Album', 'Post', 'PostMedia', 'PostPerson', 'PostTeam', 'PostLike', 'PostComment', 'PostReport', 'StoredFile']],
  ['Belge, bütçe ve kaynaklar', 'Belge verildiği andaki hâliyle saklanır, yalnızca iptal edilebilir.', ['CertificateTemplate', 'CertificateSigner', 'Certificate', 'SponsorTier', 'Sponsor', 'SponsorSupport', 'BudgetCategory', 'BudgetEntry', 'Workspace', 'WorkspaceTeam', 'Equipment', 'EquipmentAllocation', 'Meal', 'EventTask']],
]
const text = readFileSync('prisma/schema.prisma', 'utf8')
type Field = { name: string; type: string; mark: string; list: boolean; optional: boolean; relation: string | null }
const models = new Map<string, { fields: Field[]; unique: string[]; index: number }>()
const blocks = [...text.matchAll(/^model (\w+) \{\n([\s\S]*?)^\}/gm)]
const names = new Set(blocks.map((b) => b[1]!))
for (const [, name, body] of blocks) {
  const lines = body!.split('\n').map((l) => l.trim())
  const keys = (tag: string) => lines.filter((l) => l.startsWith(`@@${tag}`)).map((l) => /\[([^\]]+)\]/.exec(l)![1]!.replace(/\(.*?\)/g, ''))
  const foreign = new Set(lines.flatMap((l) => /fields: \[([^\]]+)\]/.exec(l)?.[1]!.split(',').map((s) => s.trim()) ?? []))
  const primary = new Set(keys('id').flatMap((k) => k.split(',').map((s) => s.trim())))
  const fields = lines.flatMap((l): Field[] => {
    const m = /^(\w+)\s+(\w+)(\[\])?(\?)?(.*)$/.exec(l)
    if (!m || l.startsWith('//')) return []
    const [, field, type, list, optional, rest] = m
    const mark = [(/@id\b/.test(rest!) || primary.has(field!)) && 'PK', foreign.has(field!) && 'FK', /@unique\b/.test(rest!) && 'UK'].filter(Boolean).join(', ')
    return [{ name: field!, type: type!, mark, list: !!list, optional: !!optional, relation: names.has(type!) ? rest! : null }]
  })
  models.set(name!, { fields, unique: keys('unique'), index: keys('index').length })
}
const missing = [...names].filter((n) => !GROUPS.some((g) => g[2].includes(n)))
if (missing.length) throw new Error(`Hiçbir gruba konmamış tablolar: ${missing.join(', ')}`)

const diagram = (list: string[]) => {
  const inside = new Set(list), seen = new Set<string>()
  const out = ['erDiagram']
  for (const name of list) for (const f of models.get(name)!.fields) {
    const from = /fields: \[([^\]]+)\]/.exec(f.relation ?? '')?.[1]
    if (!from || !inside.has(f.type)) continue
    const line = `  ${f.type} ${f.optional ? '|o' : '||'}--${models.get(name)!.fields.some((x) => x.name === from && /PK|UK/.test(x.mark) && !models.get(name)!.fields.some((y) => y !== x && y.mark.includes('PK'))) ? 'o|' : 'o{'} ${name} : ${from.replaceAll(/\W+/g, '_')}`
    if (!seen.has(line)) { seen.add(line); out.push(line) }
  }
  for (const name of list) {
    out.push(`  ${name} {`)
    for (const f of models.get(name)!.fields.filter((x) => x.relation === null)) out.push(`    ${f.type}${f.list ? '_dizi' : ''} ${f.name}${f.mark ? ` ${f.mark}` : ''}`)
    out.push('  }')
  }
  return out.join('\n')
}
const sql = readdirSync('prisma/migrations').filter((d) => /^\d/.test(d)).map((d) => readFileSync(`prisma/migrations/${d}/migration.sql`, 'utf8')).join('\n')
const triggers = new Map([...sql.matchAll(/CREATE TRIGGER "(\w+)"[\s\S]*?ON "(\w+)"/g)].map((m) => [`${m[2]}.${m[1]}`, 1]))
const checks = new Set([...sql.matchAll(/ADD CONSTRAINT "(\w+)" CHECK/g)].map((m) => m[1]))
const all = [...models.values()]
const relations = all.reduce((n, m) => n + m.fields.filter((f) => f.relation?.includes('fields:')).length, 0)

writeFileSync('docs/veri-modeli.md', `# Veri modeli

Bu dosyayı \`npm run er\` şemadan üretir; elle düzenlenmez. Kaynak: [schema.prisma](../prisma/schema.prisma) ve [göç dosyaları](../prisma/migrations).

${models.size} tablo, ${relations} yabancı anahtar, ${all.reduce((n, m) => n + m.unique.length + m.fields.filter((f) => f.mark.includes('UK')).length, 0)} benzersizlik kuralı, ${all.reduce((n, m) => n + m.index, 0)} ek indeks, ${checks.size} CHECK kısıtı, ${triggers.size} tetikleyici.

Tek büyük şema okunamayacağı için konulara bölündü. Bir tablo birden çok bölümde görünebilir. **PK** birincil anahtar, **FK** yabancı anahtar, **UK** benzersiz alandır. \`||\` bir, \`|o\` sıfır ya da bir, \`o{\` sıfır ya da çok demektir. Bölüm dışındaki tabloya giden anahtarlar (çoğunlukla \`eventId\` ve \`userId\`) yalnızca alan olarak görünür.

## Mükerrer kaydı engelleyen kurallar

Uygulama kodu önce denetler ve anlaşılır bir ileti verir. Aynı anda gelen isteklerde son sözü veritabanı söyler.

| Tablo | Benzersiz alanlar |
| --- | --- |
${[...models].filter(([, m]) => m.unique.length).map(([n, m]) => `| ${n} | ${m.unique.map((u) => `(${u})`).join(', ')} |`).join('\n')}
${GROUPS.map(([title, note, list]) => `\n## ${title}\n\n${note}\n\n\`\`\`mermaid\n${diagram(list)}\n\`\`\`\n`).join('')}`)
console.log(`${models.size} tablo, ${relations} ilişki yazıldı`)
