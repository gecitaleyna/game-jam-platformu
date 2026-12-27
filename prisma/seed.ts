import 'dotenv/config'
import { randomUUID } from 'node:crypto'
import type { Audience, Role } from '../src/generated/prisma/enums'
import { DEFAULT_INPUTS } from '../src/modules/jam/defaults'
import { DEFAULT_AWARDS, DEFAULT_JURY } from '../src/modules/jury/defaults'
import { openPackage } from '../src/modules/game/package'
import { rank, winnersOf } from '../src/modules/jury/score'
import { hashPassword, sha256 } from '../src/server/crypto'
import { db } from '../src/server/db'
import { storage } from '../src/server/storage'
import { runAnnouncements } from '../src/modules/notify/announcements'
import { tell } from '../src/modules/notify/notify'
import { prepare } from '../src/modules/social/media'
import { shot, type Shot } from './kareler'
import { seedResources } from './tohum-kaynak'
import { seedArchive } from './tohum-arsiv'
import { gameZip, picture, type Kind, type Scene } from './oyunlar'

/** Sentetik demo verisi. Gerçek öğrenci bilgisi içermez. Yalnızca boş veritabanında çalışır. */
const password = process.env.DEMO_PASSWORD ?? ''
if (password.length < 12) throw new Error('DEMO_PASSWORD en az 12 karakter olmalı (.env).')
if (await db.user.count()) {
  console.log('Veritabanında kayıt var, seed atlandı.')
  process.exit(0)
}

const DAY = 86_400_000
const day = (n: number, hour = 6) => new Date(Math.floor(Date.now() / DAY) * DAY + n * DAY + hour * 3_600_000)
const dates = (start: number) => ({
  applicationOpens: day(start), applicationCloses: day(start + 20, 20), campStarts: day(start + 28), campEnds: day(start + 32, 15),
  jamStarts: day(start + 33), jamEnds: day(start + 35, 15), resultsAt: day(start + 36, 15),
})
const common = {
  location: 'Balıkesir Üniversitesi, Çağış Yerleşkesi', contactEmail: 'gamejam@example.test', programmerQuota: 16, designerQuota: 8,
  rules: ['Oyun, jam süresi içinde takımın kendisi tarafından geliştirilir.', 'Hazır varlık kullanılırsa kaynağı ve lisansı belirtilir.', 'Her takımda 2 programcı ve 1 tasarımcı bulunur.', 'Son teslimden sonra oyun değiştirilemez.'],
  jamRules: ['Geliştirme jam başladığında başlar, önceden yazılmış oyun kabul edilmez.', 'Tema açıklandıktan sonra değişmez; oyun temaya açıkça bağlanmalıdır.', 'Kullanılan hazır varlıklar ve yapay zekâ araçları oyun sayfasında belirtilir.', 'Her takım günde en az bir devlog yazar.'],
  inputTypes: { create: DEFAULT_INPUTS }, juryCriteria: { create: DEFAULT_JURY }, awards: { create: DEFAULT_AWARDS },
}
const fields = {
  create: [
    { key: 'github', label: 'GitHub profili', type: 'URL' as const, position: 1 },
    { key: 'portfolyo', label: 'Portfolyo', type: 'URL' as const, position: 2 },
    { key: 'deneyim', label: 'Daha önce oyun geliştirdin mi?', type: 'SELECT' as const, required: true, options: ['Hayır, ilk kez deneyeceğim', 'Evet, bir deneme yaptım', 'Evet, birden fazla oyun yaptım'], position: 3 },
    { key: 'araclar', label: 'Bildiğin teknoloji ve araçlar', type: 'TEXT' as const, help: 'Örneğin Unity, Godot, Blender, Figma', position: 4 },
    { key: 'motivasyon', label: 'Neden katılmak istiyorsun?', type: 'TEXTAREA' as const, position: 5 },
  ].map((f) => ({ options: [] as string[], ...f })),
}
const faqs = {
  create: [
    ['Daha önce oyun yapmadım, başvurabilir miyim?', 'Evet. Kamp temel konulardan başlar. Deneyim sorusu yalnızca eğitimleri planlamak içindir.'],
    ['Takımımı kendim seçebilir miyim?', 'Hayır. Takımlar farklı sınıf ve bölümlerden kişileri buluşturacak şekilde oluşturulur.'],
    ['Başvurumu gönderdikten sonra değiştirebilir miyim?', 'Başvuru gönderilince kilitlenir. Bir hata varsa düzeltme talep edersin, organizatör onaylarsa form bir kez açılır.'],
    ['Transkriptimi kimler görür?', 'Yalnızca sen ve bu etkinliğin organizatörleri. Her görüntüleme kayıt altına alınır.'],
  ].map(([question, answer], i) => ({ question: question!, answer: answer!, position: i + 1 })),
}

const criteria = {
  create: [
    { label: 'Teknik hazırlık', help: 'Bildiği araçlar, ders ve proje geçmişi', weight: 40, position: 0 },
    { label: 'Motivasyon', help: 'Neden katılmak istediğini ne kadar net anlatmış?', weight: 35, position: 1 },
    { label: 'Portfolyo', help: 'GitHub veya çalışma örnekleri', weight: 25, position: 2 },
  ],
}

const [open, camp, review, past, jam, jury] = await Promise.all([
  db.event.create({ data: { ...common, ...dates(-6), slug: 'game-jam-3-2026', year: 2026, name: 'Oyun Geliştirme Kampı ve Game Jam 3', summary: 'Balıkesir Üniversitesi, 2026. Küçük bir tohumla başla, kampta filizlen, takımınla bir oyun açtır.', description: 'Beş günlük kampta oyun geliştirmeyi öğren, ardından takımınla iki günde kendi oyununu yap.', status: 'PUBLISHED', theme: {}, fields, faqs, criteria } }),
  db.event.create({ data: { ...common, ...dates(-30), slug: 'mini-jam-2026', year: 2026, name: 'Mini Game Jam 2026', summary: 'Tek salonda, küçük takımlarla kısa bir üretim.', description: 'Kısa oyun fikirlerini hızla denemek isteyenler için küçük bir jam.', status: 'PUBLISHED', programmerQuota: 8, designerQuota: 4, teamCount: 4, selectionPublishedAt: day(-9), fields, criteria, theme: { accent: '#ffd23f', accentDark: '#ffd96a', hero: 'gece', font: 'figtree', sections: ['takvim', 'kurallar', 'iletisim'] } } }),
  db.event.create({ data: { ...common, ...dates(-22), slug: 'bahar-kampi-2026', year: 2026, name: 'Bahar Oyun Kampı 2026', summary: 'Küçük gruplarla yoğun bir hafta.', description: 'Bir hafta boyunca küçük gruplarla prototip çıkarır, hafta sonunda jamde yarışırsın.', status: 'PUBLISHED', programmerQuota: 8, designerQuota: 4, reserveQuota: 3, theme: { accent: '#7fd069', accentDark: '#a5e08a', hero: 'bahce', font: 'baloo', sections: ['takvim', 'ekip', 'kosullar', 'iletisim'] }, fields, faqs, criteria } }),
  db.event.create({ data: { ...common, ...dates(-400), slug: 'game-jam-2-2025', year: 2025, name: 'Oyun Geliştirme Kampı ve Game Jam 2', summary: 'Derin deniz temalı ikinci buluşma.', description: 'İkinci jam denizin altına indi.', status: 'PUBLISHED', selectionPublishedAt: day(-376), fields, theme: { accent: '#1f7fc4', accentDark: '#6cc3ff', hero: 'sade' } } }),
  db.event.create({ data: { ...common, ...dates(-34), slug: 'gece-jami-2026', year: 2026, name: 'Gece Jam’i 2026', summary: 'Kökten ışığa iki uykusuz gece.', description: 'Kampı bitirenler iki gece boyunca takımlarıyla tek bir temadan oyun çıkarır.', status: 'PUBLISHED', programmerQuota: 8, designerQuota: 4, teamCount: 4, selectionPublishedAt: day(-13), teamsPublishedAt: day(-2, 14), fields, faqs, criteria, theme: { accent: '#8a7bff', accentDark: '#b3a8ff', hero: 'gece', font: 'unbounded', sections: ['takvim', 'kurallar', 'ekip', 'iletisim'] } } }),
  db.event.create({ data: { ...common, ...dates(-37), resultsAt: day(3, 15), voteOpens: day(-2, 16), voteCloses: day(2, 15), slug: 'son-damla-jami-2026', year: 2026, name: 'Son Damla Jam’i 2026', summary: 'Azalan bir şeyi anlatan oyunlar.', description: 'Takımlar iki günde “Son damla” temasından oyunlarını çıkardı. Şimdi sıra jüride ve oylarda.', status: 'PUBLISHED', programmerQuota: 8, designerQuota: 4, teamCount: 4, selectionPublishedAt: day(-16), teamsPublishedAt: day(-5, 14), fields, faqs, criteria, theme: { accent: '#e2607f', accentDark: '#ff8fb8', hero: 'bahce', font: 'baloo', sections: ['takvim', 'kurallar', 'ekip', 'iletisim'] } } }),
  db.event.create({ data: { ...common, ...dates(-760), slug: 'game-jam-1-2024', year: 2024, name: 'Oyun Geliştirme Kampı ve Game Jam 1', summary: 'Her şeyin başladığı piksel çöl.', description: 'İlk jam, piksel sanatıyla başladı.', status: 'PUBLISHED', theme: { accent: '#e0862a', accentDark: '#ffb566', hero: 'sade' } } }),
])

const passwordHash = await hashPassword(password)
const person = (email: string, name: string, roles: { role: Role; eventId: string | null }[] = []) =>
  db.user.create({ data: { email, name, passwordHash, status: 'ACTIVE', emailVerifiedAt: new Date(), roles: { create: roles } } })
const [, organizer, second, teacher, judge, candidate, assistant, participant] = await Promise.all([
  person('yonetici@example.test', 'Yönetici Demo', [{ role: 'SYSTEM_ADMIN', eventId: null }]),
  person('organizator@example.test', 'Organizatör Demo', [{ role: 'ORGANIZER', eventId: open.id }, { role: 'ORGANIZER', eventId: review.id }, { role: 'ORGANIZER', eventId: camp.id }, { role: 'ORGANIZER', eventId: jam.id }, { role: 'ORGANIZER', eventId: jury.id }]),
  person('organizator2@example.test', 'İkinci Organizatör', [{ role: 'ORGANIZER', eventId: review.id }, { role: 'INSTRUCTOR', eventId: camp.id }]),
  person('egitmen@example.test', 'Eğitmen Demo', [{ role: 'INSTRUCTOR', eventId: camp.id }, { role: 'INSTRUCTOR', eventId: jam.id }]),
  person('juri@example.test', 'Jüri Demo', [{ role: 'JUDGE', eventId: open.id }, { role: 'JUDGE', eventId: camp.id }, { role: 'JUDGE', eventId: jam.id }, { role: 'JUDGE', eventId: jury.id }]),
  person('aday@example.test', 'Aday Demo'),
  person('yardimci@example.test', 'Yardımcı Demo', [{ role: 'ASSISTANT', eventId: camp.id }, { role: 'ASSISTANT', eventId: jam.id }]),
  person('katilimci@example.test', 'Katılımcı Demo', [{ role: 'PARTICIPANT', eventId: camp.id }, { role: 'PARTICIPANT', eventId: jam.id }]),
])

const faculties = await Promise.all(
  Object.entries({
    'Mühendislik Fakültesi': ['Bilgisayar Mühendisliği', 'Elektrik-Elektronik Mühendisliği', 'Endüstri Mühendisliği', 'Makine Mühendisliği'],
    'Güzel Sanatlar Fakültesi': ['Görsel İletişim Tasarımı', 'Resim'],
    'Mimarlık Fakültesi': ['Mimarlık'],
  }).map(([name, list]) => db.faculty.create({ data: { name, departments: { create: list.map((d) => ({ name: d })) } }, include: { departments: true } })),
)
const departments = faculties.flatMap((f) => f.departments)
const firstNames = ['Elif', 'Mert', 'Zeynep', 'Can', 'Defne', 'Emir', 'Azra', 'Kerem', 'Nehir', 'Arda', 'Duru', 'Yiğit', 'Ela']
const lastNames = ['Kaya', 'Aydın', 'Arslan', 'Demir', 'Şahin', 'Çelik', 'Koç', 'Öztürk', 'Güneş', 'Polat', 'Yıldız']
const pdf = new TextEncoder().encode('%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 400 200]/Contents 4 0 R/Resources<</Font<</F<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>>>>>>>endobj\n4 0 obj<</Length 52>>stream\nBT /F 18 Tf 40 100 Td (Sentetik ornek transkript) Tj ET\nendstream endobj\ntrailer<</Root 1 0 R>>\n%%EOF')

/** Aynı i her etkinlikte aynı sentetik öğrenciyi verir; böylece "önceki yıl reddedildi" tanıması denenebilir. */
async function apply(event: { id: string }, user: { id: string; name: string }, i: number, submittedAt: Date) {
  const formFields = await db.formField.findMany({ where: { eventId: event.id } })
  const designer = i % 3 === 2
  const storageKey = `transkript/${randomUUID()}`
  await storage.put(storageKey, pdf)
  const pool = departments.filter((d) => designer === ['Görsel İletişim Tasarımı', 'Resim', 'Mimarlık'].includes(d.name))
  const core = { fullName: user.name, studentNo: String(202100000000 + i * 7919), phone: `+905${String(550000000 + i * 1237)}`, departmentId: pool[(i * 5) % pool.length]!.id, classYear: [2, 3, 2, 3, 1, 4, 2, 3, 5][i % 9]!, gpa: Math.round((2.1 + ((i * 37) % 190) / 100) * 100) / 100, category: designer ? ('DESIGNER' as const) : ('PROGRAMMER' as const) }
  const answers = { github: i === 0 ? 'https://github.com/octocat' : '', deneyim: formFields.find((f) => f.key === 'deneyim')!.options[i % 3]!, araclar: designer ? 'Figma, Blender' : 'Unity, C#', motivasyon: 'Bir oyunu baştan sona bir takımla bitirmek istiyorum.' }
  const transcript = await db.storedFile.create({ data: { ownerId: user.id, eventId: event.id, kind: 'TRANSCRIPT', storageKey, originalName: 'transkript.pdf', mime: 'application/pdf', size: pdf.byteLength, sha256: sha256(pdf) } })
  return db.application.create({
    data: {
      ...core, status: 'SUBMITTED', submittedAt, eventId: event.id, userId: user.id, transcriptId: transcript.id,
      answers: { create: formFields.flatMap((f) => { const value = (answers as Record<string, string>)[f.key]; return value ? [{ fieldId: f.id, value }] : [] }) },
      revisions: { create: { number: 1, data: { ...core, answers } } },
    },
  })
}

const students: { id: string; name: string }[] = []
for (let i = 0; i < 46; i++) students.push(await db.user.create({ data: { email: `ogrenci${i + 1}@example.test`, name: `${firstNames[i % 13]} ${lastNames[(i * 7) % 11]}`, status: 'ACTIVE' } }))

// Başvurusu açık etkinlik
for (const [i, user] of students.entries()) {
  const app = await apply(open, user, i, new Date(Date.now() - i * 9_700_000 - 3_600_000))
  const reason = i === 3 ? 'Not ortalamamı 3,2 yerine 2,3 yazmışım.' : i === 11 ? 'Telefon numaram değişti, güncellemek istiyorum.' : null
  if (reason) await db.correctionRequest.create({ data: { applicationId: app.id, reason } })
}

// Geçen yılın arşivi: üç kişi kabul edilmemişti
for (const i of [1, 4, 5]) {
  const app = await apply(past, students[i]!, i, day(-390))
  await db.selection.create({ data: { applicationId: app.id, eventId: past.id, category: app.category!, outcome: 'REJECTED', score: 40 + i, rank: 20 + i } })
}

// Değerlendirme aşaması: ikinci organizatör son üç aday dışında herkesi puanladı, ilki yalnızca birkaçını
const criterionRows = await db.criterion.findMany({ where: { eventId: review.id } })
const pool = [candidate, ...students.slice(1, 27)]
for (const [i, user] of pool.entries()) {
  const app = await apply(review, user, i, day(-20 + (i % 15)))
  const reviewers = [...(i < 24 ? [second] : []), ...(i % 5 === 0 ? [organizer] : [])]
  for (const [n, reviewer] of reviewers.entries()) {
    await db.review.create({ data: { applicationId: app.id, reviewerId: reviewer.id, scores: { create: criterionRows.map((c, k) => ({ criterionId: c.id, value: i === 0 ? 9 : 3 + ((i * 5 + k * 3 + n * 2) % 8) })) } } })
  }
}
// Kampı süren etkinlik: 8 programcı ve 4 tasarımcı kabul edildi
const attendees = [participant, ...students.slice(27, 38)]
for (const [n, user] of attendees.entries()) {
  const app = await apply(camp, user, n === 0 ? 62 : 26 + n, day(-25 + (n % 10)))
  await db.selection.create({ data: { applicationId: app.id, eventId: camp.id, category: app.category!, outcome: 'MAIN', score: 92 - n * 2, rank: n + 1 } })
  await db.invitation.create({ data: { applicationId: app.id, eventId: camp.id, category: app.category!, status: 'ACCEPTED', expiresAt: day(-5), respondedAt: day(-7) } })
  if (n) await db.roleAssignment.create({ data: { userId: user.id, role: 'PARTICIPANT', eventId: camp.id } })
}
await db.payRate.createMany({ data: [
  { eventId: camp.id, role: 'INSTRUCTOR', hourlyKurus: 60_000 }, { eventId: camp.id, role: 'ASSISTANT', hourlyKurus: 30_000 }, { eventId: camp.id, role: 'INSTRUCTOR', userId: second.id, hourlyKurus: 75_000 },
] })

const QUARTER = 900_000
const live = new Date(Math.floor((Date.now() - 600_000) / QUARTER) * QUARTER)
type Plan = { title: string; description: string; location: string; startsAt: Date; endsAt: Date; staff: [string, 'INSTRUCTOR' | 'ASSISTANT'][]; mandatory?: boolean; status?: 'CANCELLED' }
const lab = 'Bilgisayar Lab 1'
const plan: Plan[] = [
  { title: 'Açılış ve tanışma', description: 'Kampın akışı, kurallar ve ekiple tanışma.', location: 'Konferans salonu', startsAt: day(-2, 6), endsAt: day(-2, 7), staff: [] },
  { title: 'Unity ile ilk sahne', description: 'Arayüz, sahne, oyun nesneleri ve bileşenler.\nLaptopunda Unity 6 kurulu gelsin.', location: lab, startsAt: day(-2, 7.5), endsAt: day(-2, 10), staff: [[teacher.id, 'INSTRUCTOR'], [assistant.id, 'ASSISTANT']] },
  { title: 'Oyun tasarımının temelleri', description: 'Çekirdek döngü, hedef, engel ve ödül.', location: 'Amfi 2', startsAt: day(-2, 11), endsAt: day(-2, 13.5), staff: [[second.id, 'INSTRUCTOR']] },
  { title: 'C# ile oyuncu hareketi', description: 'Girdi, fizik ve kamera takibi.', location: lab, startsAt: day(-1, 6.5), endsAt: day(-1, 9.5), staff: [[teacher.id, 'INSTRUCTOR'], [assistant.id, 'ASSISTANT']] },
  { title: 'Blender ile modelleme', description: 'Basit şekillerden oyuna hazır model.', location: 'Tasarım atölyesi', startsAt: day(-1, 11), endsAt: day(-1, 13), staff: [[second.id, 'INSTRUCTOR']], mandatory: false },
  { title: 'Hata ayıklama kliniği', description: 'Projendeki hatayı getir, birlikte çözelim.', location: lab, startsAt: day(-1, 11), endsAt: day(-1, 13), staff: [[assistant.id, 'ASSISTANT']], mandatory: false },
  { title: 'Git ile takım çalışması', description: 'Depo, dal ve birleştirme. Çakışma nasıl çözülür?', location: lab, startsAt: live, endsAt: new Date(+live + 7_200_000), staff: [[teacher.id, 'INSTRUCTOR'], [assistant.id, 'ASSISTANT']] },
  { title: 'Ses ve oyun hissi', description: 'Ses efektleri, ekran sarsıntısı ve zamanlama.', location: lab, startsAt: day(1, 7), endsAt: day(1, 9.5), staff: [[second.id, 'INSTRUCTOR']] },
  { title: 'Sanal gerçeklik tanıtımı', description: 'Başlıkla kısa bir deneme.', location: 'Amfi 2', startsAt: day(1, 11), endsAt: day(1, 12.5), staff: [], mandatory: false, status: 'CANCELLED' },
  { title: 'Oyunu paketleme ve yayınlama', description: 'HTML5 çıktısı, boyut ve test.', location: lab, startsAt: day(2, 6.5), endsAt: day(2, 9), staff: [[teacher.id, 'INSTRUCTOR']] },
]
const addTraining = ({ staff, ...t }: Plan) => db.training.create({ data: { ...t, eventId: camp.id, staff: { create: staff.map(([userId, role]) => ({ userId, role })) } }, include: { staff: true } })
const trainings: Awaited<ReturnType<typeof addTraining>>[] = []
for (const t of plan) trainings.push(await addTraining(t))

// Son iki günün yoklaması kapandı; bir katılımcı devam koşulunun altında
for (const t of trainings.slice(0, 5)) {
  const n = trainings.indexOf(t)
  const status = (i: number) => (i === 7 ? (['ABSENT', 'LATE', 'ABSENT', 'PRESENT', 'ABSENT'] as const)[n]! : i === 4 && n === 1 ? ('EXCUSED' as const) : (i + n * 3) % 11 === 5 ? ('LATE' as const) : ('PRESENT' as const))
  const at = new Date(+t.startsAt + 300_000)
  await db.attendance.createMany({ data: attendees.map((u, i) => ({ trainingId: t.id, userId: u.id, status: status(i), method: status(i) === 'ABSENT' ? 'SYSTEM' : status(i) === 'EXCUSED' ? 'MANUAL' : 'QR', createdAt: at })) })
  await db.attendanceChange.createMany({ data: attendees.map((u, i) => ({ trainingId: t.id, userId: u.id, after: status(i) === 'EXCUSED' ? 'ABSENT' : status(i), method: status(i) === 'ABSENT' || status(i) === 'EXCUSED' ? 'SYSTEM' : 'QR', createdAt: at })) })
  await db.training.update({ where: { id: t.id }, data: { attendanceClosedAt: t.endsAt } })
}
await db.attendanceChange.create({ data: { trainingId: trainings[1]!.id, userId: attendees[4]!.id, actorId: organizer.id, before: 'ABSENT', after: 'EXCUSED', method: 'MANUAL', reason: 'Sağlık raporu iletti.', createdAt: day(-1, 5) } })

// Hakedişler: ödenen, düzeltilen ve onay bekleyen
const approved = (minutes: number, hourlyKurus: number) => ({ actualMinutes: minutes, status: 'APPROVED' as const, approvedMinutes: minutes, hourlyKurus, amountKurus: (minutes * hourlyKurus) / 60, approvedById: organizer.id, approvedAt: day(-1, 15) })
await db.earning.create({ data: { staffId: trainings[1]!.staff.find((s) => s.userId === teacher.id)!.id, ...approved(150, 60_000), status: 'PAID', paidAt: day(-1, 16), paymentNote: 'Havale, dekont 1042' } })
await db.earning.create({ data: { staffId: trainings[1]!.staff.find((s) => s.userId === assistant.id)!.id, ...approved(150, 30_000) } })
const corrected = await db.earning.create({ data: { staffId: trainings[2]!.staff[0]!.id, ...approved(150, 75_000) } })
await db.$transaction([
  db.earningCorrection.create({ data: { earningId: corrected.id, actorId: organizer.id, reason: 'Ders soru cevapla yarım saat uzadı.', beforeMinutes: 150, beforeHourly: 75_000, beforeAmount: 187_500, afterMinutes: 180, afterHourly: 75_000, afterAmount: 225_000 } }),
  db.earning.update({ where: { id: corrected.id }, data: { approvedMinutes: 180, amountKurus: 225_000 } }),
])
await db.earning.create({ data: { staffId: trainings[3]!.staff.find((s) => s.userId === teacher.id)!.id, actualMinutes: 195 } })

const slide = `materyal/${randomUUID()}`
await storage.put(slide, pdf)
const file = await db.storedFile.create({ data: { ownerId: teacher.id, eventId: camp.id, kind: 'MATERIAL', storageKey: slide, originalName: 'unity-ilk-sahne.pdf', mime: 'application/pdf', size: pdf.byteLength, sha256: sha256(pdf) } })
await db.trainingMaterial.createMany({ data: [
  { trainingId: trainings[1]!.id, kind: 'FILE', title: 'Ders sunumu', fileId: file.id, createdById: teacher.id },
  { trainingId: trainings[1]!.id, kind: 'LINK', title: 'Unity kullanım kılavuzu', content: 'https://docs.unity3d.com/Manual/index.html', createdById: teacher.id },
  { trainingId: trainings[6]!.id, kind: 'NOTE', title: 'Derse gelmeden', content: 'Git kur ve bir GitHub hesabı aç.', createdById: teacher.id },
] })
await db.trainingQuestion.create({ data: { trainingId: trainings[1]!.id, authorId: participant.id, body: 'Sahneyi kaydettim ama açınca nesneler görünmüyor. Neden olabilir?', createdAt: day(-2, 11), answers: { create: { authorId: teacher.id, body: 'Büyük ihtimalle yeni bir sahne açılıyor. Assets klasöründen kaydettiğin sahneye çift tıkla.', createdAt: day(-2, 12) } } } })
await db.trainingQuestion.create({ data: { trainingId: trainings[3]!.id, authorId: attendees[2]!.id, body: 'Karakter duvara yapışıyor, bunu nasıl çözerim?' } })
await db.trainingRating.createMany({ data: attendees.slice(1, 7).map((u, i) => ({ trainingId: trainings[1]!.id, userId: u.id, score: i % 3 === 2 ? 4 : 5, comment: i === 0 ? 'Örnekler çok anlaşılırdı.' : i === 3 ? 'Biraz daha yavaş olabilirdi.' : null })) })

// ── Yaratıcı girdiler, takımlar ve jam ──
const words = ['kök', 'yankı', 'sis', 'pusula', 'fener', 'gelgit', 'iplik', 'kabuk', 'çatlak', 'göç', 'tohum', 'gölge']
const colors = ['#ff6f61', '#2f9e8f', '#ffb020', '#5b6cff', '#e2607f', '#7cc562', '#b86bff', '#1f7fc4', '#f28f3b', '#35b58a', '#c94c6e', '#ffd23f']
const sentences = ['Karanlıkta ilk açan çiçek kimdi?', 'Geri dönmek için önce kaybolman gerekir.', 'Her kapı başka bir mevsime açılıyor.', 'Işığı taşıyan yolunu göremez.']
/** limit: kişinin doldurduğu girdi sayısı; kalanlar eksik görünür. */
async function fillInputs(event: { id: string }, users: { id: string }[], limit: (n: number) => number) {
  const types = await db.inputType.findMany({ where: { eventId: event.id }, orderBy: { position: 'asc' } })
  await db.inputEntry.createMany({
    data: users.flatMap((u, n) => types.flatMap((t) => Array.from({ length: t.count }, (_, slot) => ({ typeId: t.id, userId: u.id, slot, value: t.kind === 'WORD' ? words[(n * 2 + slot) % 12]! : t.kind === 'COLOR' ? colors[(n * 5 + slot * 3) % 12]! : sentences[(n + Math.floor(n / 4)) % 4]! }))).slice(0, limit(n))),
  })
}
await fillInputs(camp, attendees, (n) => (n === 0 ? 2 : n % 5 === 3 ? 0 : n % 4 === 2 ? 4 : 5))
await db.jamTheme.create({ data: { eventId: camp.id, title: 'Son ışık', description: 'Işığın azaldığı bir dünyada geçen kısa bir oyun yapın.', revealAt: camp.jamStarts } })

const jammers = [...[39, 40, 42, 43, 45, 30, 31, 33].map((i) => ({ i, user: students[i]! })), { i: 62, user: participant }, ...[38, 41, 44].map((i) => ({ i, user: students[i]! }))]
for (const [n, { i, user }] of jammers.entries()) {
  const app = await apply(jam, user, i, day(-28 + (n % 10)))
  await db.selection.create({ data: { applicationId: app.id, eventId: jam.id, category: app.category!, outcome: 'MAIN', score: 90 - n * 2, rank: n + 1 } })
  await db.invitation.create({ data: { applicationId: app.id, eventId: jam.id, category: app.category!, status: 'ACCEPTED', expiresAt: day(-9), respondedAt: day(-11) } })
  if (user !== participant) await db.roleAssignment.create({ data: { userId: user.id, role: 'PARTICIPANT', eventId: jam.id } })
}
await fillInputs(jam, jammers.map((j) => j.user), () => 5)
await db.jamTheme.create({ data: { eventId: jam.id, title: 'Köklerin altında', description: 'Toprağın altında kalan bir şeyi gün ışığına çıkaran bir oyun yapın. Kök; aile, anı ya da gerçek bir ağaç olabilir.', revealAt: jam.jamStarts, announcedAt: jam.jamStarts } })
await db.jamExtension.create({ data: { eventId: jam.id, beforeEnds: new Date(+jam.jamEnds - 7_200_000), afterEnds: jam.jamEnds, reason: 'Salonda iki saat internet kesildi.', actorId: organizer.id, createdAt: day(-1, 16) } })

const groups = [0, 1, 2, 3].map((t) => [jammers[t]!.user, jammers[t + 4]!.user, jammers[t + 8]!.user])
const settings = { teamCount: 4, teamProgrammers: 2, teamDesigners: 1, onlyEligible: false }
await db.teamDraw.createMany({ data: [
  { eventId: jam.id, number: 1, method: 'RANDOM', settings: { ...settings, gap: 9.3 }, result: [0, 1, 2, 3].map((t) => [jammers[t * 2]!, jammers[t * 2 + 1]!, jammers[11 - t]!].map((j) => j.user.id)), createdById: organizer.id, createdAt: day(-2, 13) },
  { eventId: jam.id, number: 2, method: 'BALANCED', settings: { ...settings, gap: 4 }, result: groups.map((g) => g.map((u) => u.id)), createdById: organizer.id, createdAt: day(-2, 13.2) },
] })
const about = [
  { name: 'Kök Salanlar', profile: 'Bir ağacın köklerinde saklı anıları toplayan sakin bir bulmaca oyunu yapıyoruz.', repoUrl: 'https://github.com/octocat/Hello-World' },
  { name: 'Yankı Atölyesi', profile: 'Sesin yankısıyla yön bulunan bir mağara oyunu.', repoUrl: 'https://github.com/octocat/Spoon-Knife' },
  { name: 'Gece Vardiyası', profile: 'İki köstebeğin tek ekranda çalıştığı bir işbirliği oyunu.' },
  {},
]
const teams: { id: string }[] = []
for (const [t, members] of groups.entries()) {
  teams.push(await db.team.create({ data: { eventId: jam.id, number: t + 1, name: `Takım ${t + 1}`, createdAt: day(-2, 13.2), ...about[t], members: { create: members.map((u, k) => ({ user: { connect: { id: u.id } }, category: k === 2 ? ('DESIGNER' as const) : ('PROGRAMMER' as const) })) } } }))
}
const taskList: [team: number, title: string, status: 'TODO' | 'DOING' | 'DONE', who: number | null][] = [
  [0, 'Oyunun çekirdek döngüsünü kâğıtta dene', 'DONE', 2], [0, 'Kök çizim sistemi', 'DONE', 0], [0, 'Anı parçalarının modelleri', 'DOING', 2], [0, 'Bulmaca kaydetme ve yükleme', 'DOING', 1], [0, 'Ana menü', 'TODO', 2], [0, 'Rüzgâr ve yaprak sesleri', 'TODO', null],
  [1, 'Yankı dalgası efekti', 'DONE', 0], [1, 'Mağara bölümleri', 'DOING', 2], [1, 'Kontrolcü desteği', 'TODO', 1], [2, 'Bölünmüş ekran kamerası', 'DOING', 0], [2, 'Köstebek animasyonları', 'TODO', 2],
]
for (const [t, title, status, who] of taskList) await db.teamTask.create({ data: { teamId: teams[t]!.id, title, status, assigneeId: who === null ? null : groups[t]![who]!.id, createdById: groups[t]![0]!.id } })
await db.devlog.createMany({ data: [
  { teamId: teams[0]!.id, authorId: groups[0]![0]!.id, title: 'İlk gece: kökler büyüyor', body: 'Kökler artık farenin gittiği yöne doğru uzuyor. Çok hızlı çizince kopuyordu, noktaları seyrelterek çözdük.\n\nYarın anı parçalarını yerleştireceğiz.', createdAt: day(-1, 19) },
  { teamId: teams[0]!.id, authorId: participant.id, title: 'Renk paleti seçildi', body: 'Üçümüzün renklerinden tek bir palet çıkardık: sıcak toprak, turkuaz ışık.', createdAt: new Date(Math.min(Date.now(), +day(0, 5))) },
  { teamId: teams[1]!.id, authorId: groups[1]![1]!.id, title: 'Karanlıkta ilk adım', body: 'Ses dalgası duvara çarpınca duvarın çizgisi görünüyor.', createdAt: day(-1, 17) },
] })
const ask = (t: number, by: number, title: string, body: string, rest: { status?: 'CLAIMED' | 'RESOLVED'; helperId?: string; claimedAt?: Date; resolvedAt?: Date; messages?: { create: { authorId: string; body: string }[] } } = {}) =>
  db.supportRequest.create({ data: { eventId: jam.id, teamId: teams[t]!.id, createdById: groups[t]![by]!.id, title, body, createdAt: day(-1, 12 + t), ...rest } })
await ask(0, 1, 'Kayıt dosyası tarayıcıda siliniyor', 'HTML5 çıktısında sayfayı yenileyince ilerleme kayboluyor. Masaüstünde sorun yok.')
await ask(1, 0, 'Işık çok yavaşlatıyor', 'Aynı anda on yankı olunca kare hızı düşüyor.', { status: 'CLAIMED', helperId: teacher.id, claimedAt: day(-1, 14), messages: { create: [{ authorId: teacher.id, body: 'Her yankı için ayrı ışık yerine tek bir gölgelendirici kullanmayı deneyin. Uğrayıp birlikte bakalım.' }] } })
await ask(2, 0, 'Git birleştirme çakışması', 'Sahne dosyasında çakışma çıktı, kimsenin işi kaybolmasın istiyoruz.', { status: 'RESOLVED', helperId: assistant.id, claimedAt: day(-1, 14), resolvedAt: day(-1, 15), messages: { create: [{ authorId: assistant.id, body: 'Sahneyi parçalara ayırdık, artık herkes kendi parçasında çalışıyor.' }] } })

// ── Oyunlar, jüri ve oylama ──
type Work = { title: string; description: string; genre: string; engine: string; technologies: string[]; instructions: string; scene: Scene; play?: Kind; downloadUrl?: string; sea?: boolean; notes: string[] }
async function store(folder: string, data: Uint8Array) {
  const storageKey = `${folder}/${randomUUID()}`
  await storage.put(storageKey, data)
  return storageKey
}
/** Uygulamanın yaptığı gibi: sayfa, görseller, sürümler, sonra jüriye sunulan sürüm. */
async function addGame(event: { id: string }, team: { id: string }, members: { id: string; name: string }[], w: Work, lastAt: Date, publishedAt: Date | null) {
  const owner = members[0]!.id
  const image = async (kind: 'GAME_COVER' | 'GAME_SHOT', v: number) => {
    const data = await picture(w.scene, v, w.sea && !!w.play)
    return db.storedFile.create({ data: { ownerId: owner, eventId: event.id, kind, storageKey: await store('gorsel', data), originalName: 'gorsel.webp', mime: 'image/webp', size: data.byteLength, sha256: sha256(data) } })
  }
  const { title, description, genre, engine, technologies, instructions } = w
  const slug = title.toLocaleLowerCase('tr').replace(/ı/g, 'i').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-')
  const credits = members.map((m, i) => ({ userId: m.id, name: m.name, duty: ['Oynanış programlama', 'Bölüm tasarımı ve ses', 'Görseller ve animasyon'][i]! }))
  const page = { title, description, genre, engine, technologies, instructions }
  const cover = await image('GAME_COVER', 0)
  const shots = [await image('GAME_SHOT', 1), await image('GAME_SHOT', 2)]
  const game = await db.game.create({ data: { ...page, slug, teamId: team.id, eventId: event.id, coverId: cover.id, credits: { create: credits }, shots: { create: shots.map((f) => ({ fileId: f.id })) } } })
  let last = ''
  for (const [i, notes] of w.notes.entries()) {
    const zip = w.play ? await gameZip(w.play, title, w.sea) : null
    const file = zip && (await db.storedFile.create({ data: { ownerId: owner, eventId: event.id, kind: 'GAME_FILE', storageKey: await store('paket', zip), originalName: `${slug}.zip`, mime: 'application/zip', size: zip.byteLength, sha256: sha256(zip) } }))
    const version = await db.gameVersion.create({ data: { gameId: game.id, number: i + 1, notes, fileId: file?.id, downloadUrl: w.downloadUrl, playable: !!zip, submittedById: members[i % 3]!.id, submittedAt: new Date(+lastAt - (w.notes.length - 1 - i) * 7 * 3_600_000), snapshot: { ...page, videoUrl: null, repoUrl: null, credits } } })
    if (zip) for (const f of openPackage(zip).files) await db.gameAsset.create({ data: { versionId: version.id, path: f.path, storageKey: await store('oyun', f.data), size: f.data.byteLength } })
    last = version.id
  }
  return db.game.update({ where: { id: game.id }, data: { finalVersionId: last, publishedAt } })
}
const addTeams = async (event: { id: string }, from: number, names: string[], at: Date) => {
  const out = []
  for (const [t, name] of names.entries()) {
    const members = students.slice(from + t * 3, from + t * 3 + 3)
    await db.roleAssignment.createMany({ data: members.map((m) => ({ userId: m.id, role: 'PARTICIPANT' as const, eventId: event.id })) })
    const team = await db.team.create({ data: { eventId: event.id, number: t + 1, name, createdAt: at, members: { create: members.map((u, k) => ({ userId: u.id, category: k === 2 ? ('DESIGNER' as const) : ('PROGRAMMER' as const) })) } } })
    out.push({ team, members })
  }
  return out
}
const jurors = [judge, ...(await Promise.all([['selin.er', 'Selin Er'], ['baris.tan', 'Barış Tan']].map(([mail, name]) => db.user.create({ data: { email: `${mail}@example.test`, name: name!, status: 'ACTIVE' } }))))]
for (const j of jurors.slice(1)) await db.roleAssignment.createMany({ data: [past, jury].map((e) => ({ userId: j.id, role: 'JUDGE' as const, eventId: e.id })) })
async function score(event: { id: string }, game: { id: string }, judgeId: string, values: number[], feedback: string, at: Date | null) {
  const list = await db.juryCriterion.findMany({ where: { eventId: event.id }, orderBy: { position: 'asc' } })
  const row = await db.juryReview.create({ data: { gameId: game.id, judgeId, feedback, scores: { create: values.map((value, i) => ({ criterionId: list[i]!.id, value })) } } })
  if (at) await db.juryReview.update({ where: { id: row.id }, data: { status: 'SUBMITTED', submittedAt: at } })
}

// Süren jam: bir takım ilk sürümünü teslim etti
await addGame(jam, teams[0]!, groups[0]!, { title: 'Kök Anıları', description: 'Yaşlı bir ağacın kökünü toprağın altında yönlendir ve kaybolan sekiz anıyı bul. Her anı kökü biraz daha hızlandırır.', genre: 'Beceri ve bulmaca', engine: 'Motorsuz, Canvas', technologies: ['JavaScript', 'Canvas 2D'], instructions: 'Sol ve sağ ok tuşlarıyla ya da fareyle kökü yönlendir. Taşlara, kenarlara ve kendi köküne çarpma.', scene: 'kok', play: 'kok', notes: ['Kök çizimi ve anı toplama çalışıyor. Ses yok.'] }, new Date(Math.min(Date.now() - 3_600_000, +day(0, 5))), null)

// Jüri aşaması: üç oyun yayında, bir takım teslim edemedi, oylama açık
const jurySquads = await addTeams(jury, 0, ['Damla Durağı', 'Yarasa Kulübü', 'Kum Tanesi', 'Son Dakika'], day(-5, 13))
await db.jamTheme.create({ data: { eventId: jury.id, title: 'Son damla', description: 'Azalan, tükenen ya da taşan bir şeyi oyunun merkezine koyun.', revealAt: jury.jamStarts, announcedAt: jury.jamStarts } })
const juryWorks: Work[] = [
  { title: 'Son Damla', description: 'Kuraklığın ortasında tek bir saksı kaldı. Damlaları yakala, közlerden kaç ve çiçeği açana kadar büyüt.\n\nSu azaldıkça çiçeğin büyümesi durur; ne kadar bekleyeceğine sen karar verirsin.', genre: 'Refleks', engine: 'Motorsuz, Canvas', technologies: ['JavaScript', 'Canvas 2D', 'Aseprite'], instructions: 'Saksıyı fareyle ya da sol ve sağ okla taşı. Mavi damlalar su verir, kırmızı közler suyu buharlaştırır.', scene: 'damla', play: 'damla', notes: ['Damlalar ve saksı.', 'Közler eklendi, zorluk zamanla artıyor.', 'Çiçek salınımı ve bitiş ekranı.'] },
  { title: 'Yankı Fısıltısı', description: 'Işığın son damlası da bitti. Mağaranın duvarlarını yalnızca sesinin yankısıyla görebilirsin.', genre: 'Labirent', engine: 'Motorsuz, Canvas', technologies: ['JavaScript', 'Canvas 2D'], instructions: 'Ok tuşlarıyla yürü, boşluk tuşuyla ses çıkar. Üç bölümü en az sesle bitirmeye çalış.', scene: 'yanki', play: 'yanki', notes: ['Üç bölüm oynanabiliyor.', 'Yankı daha uzağa ulaşıyor.'] },
  { title: 'Kum Saati', description: 'Her adımın bir kum tanesi harcadığı, zamanı geri çevirerek ilerlenen bir bulmaca oyunu.', genre: 'Bulmaca', engine: 'Unity', technologies: ['Unity 6', 'C#', 'Blender'], instructions: 'WASD ile yürü, R ile kum saatini çevir.', scene: 'kum', downloadUrl: 'https://example.com/kum-saati', notes: ['Beş bölümlük Windows sürümü.'] },
]
const juryGames: { id: string }[] = []
for (const [i, w] of juryWorks.entries()) juryGames.push(await addGame(jury, jurySquads[i]!.team, jurySquads[i]!.members, w, new Date(+jury.jamEnds - (i + 1) * 1_500_000), day(-2, 15.8)))
await db.award.createMany({ data: [{ eventId: jury.id, name: 'En özgün fikir', kind: 'CRITERION', position: 4, criterionId: (await db.juryCriterion.findFirstOrThrow({ where: { eventId: jury.id, label: 'Özgünlük' } })).id }, { eventId: jury.id, name: 'Jüri özel ödülü', kind: 'MANUAL', position: 5 }] })
await score(jury, juryGames[0]!, jurors[1]!.id, [9, 9, 8, 7, 7], 'Bekleme kararı oyunu çok güzel geriyor. Közlerin gelişi biraz daha önceden sezdirilebilir.', day(-1, 10))
await score(jury, juryGames[1]!, jurors[1]!.id, [8, 7, 9, 8, 10], 'Yankı fikri baştan sona tutarlı. İkinci bölümde yön bulmak gereğinden zor.', day(-1, 11))
await score(jury, juryGames[0]!, jurors[2]!.id, [8, 10, 8, 8, 7], 'Temaya en net bağlanan oyun. Bitiş ekranı daha doyurucu olabilir.', day(-1, 12))
await score(jury, juryGames[1]!, judge.id, [8, 7, 9], 'Ses dalgasının duvarda bıraktığı iz çok etkileyici.', null)
const voters = [...students.slice(12, 30), candidate]
await db.vote.createMany({ data: voters.slice(0, 18).map((u, i) => ({ eventId: jury.id, voterId: u.id, gameId: juryGames[i % 5 === 4 ? 2 : i % 2]!.id, ipHash: sha256(`demo-${i < 13 && i % 2 === 0 ? 'yurt' : i}`).slice(0, 16), createdAt: day(-1, 8 + (i % 10)) })) })

// Arşiv: sonuçları açıklanmış jam
const oldSquads = await addTeams(past, 12, ['Derin Ekip', 'Mürekkep', 'Batık Raf', 'Mercan'], day(-368, 13))
await db.event.update({ where: { id: past.id }, data: { teamsPublishedAt: day(-368, 14) } })
const oldWorks: Work[] = [
  { title: 'Fener Balığı', description: 'Işığını kaybeden bir fener balığı, sesinin yankısıyla yüzeye çıkan yolu arıyor.', genre: 'Labirent', engine: 'Motorsuz, Canvas', technologies: ['JavaScript', 'Canvas 2D'], instructions: 'Ok tuşlarıyla yüz, boşluk tuşuyla ses çıkar.', scene: 'yanki', play: 'yanki', sea: true, notes: ['Yarışma sürümü.'] },
  { title: 'İnci Avı', description: 'Akıntıyla gelen incileri topla, denizanalarından kaç ve resifteki çiçeği büyüt.', genre: 'Refleks', engine: 'Motorsuz, Canvas', technologies: ['JavaScript', 'Canvas 2D'], instructions: 'Fareyle ya da sol ve sağ okla hareket et.', scene: 'damla', play: 'damla', sea: true, notes: ['Yarışma sürümü.'] },
  { title: 'Batık Kütüphane', description: 'Suyun altında kalan bir kütüphanede kitapları doğru rafa yerleştirerek hikâyeyi tamamla.', genre: 'Bulmaca', engine: 'Godot', technologies: ['Godot 4', 'GDScript'], instructions: 'Kitapları fareyle sürükle.', scene: 'batik', downloadUrl: 'https://example.com/batik-kutuphane', sea: true, notes: ['Yarışma sürümü.'] },
  { title: 'Mercan Nöbeti', description: 'Resifi gece boyunca koruyan iki nöbetçinin birlikte oynanan hikâyesi.', genre: 'İşbirliği', engine: 'Unity', technologies: ['Unity', 'C#'], instructions: 'İki oyuncu: WASD ve ok tuşları.', scene: 'mercan', downloadUrl: 'https://example.com/mercan-nobeti', sea: true, notes: ['Yarışma sürümü.'] },
]
const oldScores = [[[9, 9, 9, 8, 9], [9, 8, 9, 9, 9]], [[8, 9, 8, 8, 7], [8, 8, 9, 8, 8]], [[7, 9, 8, 7, 9], [8, 8, 7, 7, 8]], [[7, 6, 9, 6, 7], [6, 7, 8, 7, 7]]]
const oldGames: { id: string }[] = []
for (const [i, w] of oldWorks.entries()) {
  const game = await addGame(past, oldSquads[i]!.team, oldSquads[i]!.members, w, new Date(+past.jamEnds - (i + 1) * 1_800_000), day(-365, 16))
  for (const [k, j] of jurors.slice(1).entries()) await score(past, game, j.id, oldScores[i]![k]!, 'Derli toplu, bitmiş hissi veren bir oyun. Zorluk eğrisi biraz daha yumuşak olabilir.', day(-364, 10))
  oldGames.push(game)
}
{
  const list = await db.juryCriterion.findMany({ where: { eventId: past.id }, orderBy: { position: 'asc' } })
  const rows = rank(oldGames.map((g, i) => ({ gameId: g.id, votes: [21, 34, 17, 26][i]!, reviews: oldScores[i]!.map((r) => r.map((value, k) => ({ criterionId: list[k]!.id, value }))) })), list, 'CRITERIA')
  await db.gameResult.createMany({ data: rows.map(({ gameId, score, rank, votes, judges }) => ({ gameId, eventId: past.id, score, rank, votes, judges })) })
  for (const a of await db.award.findMany({ where: { eventId: past.id } })) await db.awardWinner.createMany({ data: winnersOf(a, rows).map((gameId) => ({ awardId: a.id, gameId })) })
  await db.event.update({ where: { id: past.id }, data: { resultsFinalizedAt: day(-364, 12), resultsAnnouncedAt: past.resultsAt } })
}

// Duyurular: gönderilmiş olanlar gerçek dağıtım işleviyle gider, biri ileri tarihte bekler.
const announce = (event: { id: string }, title: string, body: string, audience: Audience[], publishAt: Date, onEventPage = false) => ({ eventId: event.id, authorId: organizer.id, title, body, audience, onEventPage, byMail: false, publishAt, createdAt: publishAt < new Date() ? publishAt : new Date() })
await db.announcement.createMany({ data: [
  announce(camp, 'Bugünkü eğitim Lab 1’de', 'Lab 2’nin projektörü bozulduğu için bugünkü eğitim Bilgisayar Lab 1’de. Saat değişmedi, yanına kulaklığını al.', ['PARTICIPANT', 'INSTRUCTOR', 'ASSISTANT'], new Date(Date.now() - 5 * 3_600_000)),
  announce(camp, 'Kamp başladı, hoş geldin', 'Beş gün boyunca her sabah 09.00’da kapıdayız. Yoklama için panelindeki QR kodunu hazır tut.', ['PARTICIPANT'], day(-3, 7)),
  announce(jam, 'Gece salonu açık', 'Mühendislik binasının giriş kapısı 23.00’ten sonra kartla açılıyor. Çay ve kurabiye B blok girişinde.\n\nÇıkarken ışıkları açık bırakma.', ['PARTICIPANT', 'INSTRUCTOR', 'ASSISTANT'], new Date(Date.now() - 3 * 3_600_000)),
  announce(jury, 'Halk oylaması başladı', 'Oyunları oyna, en sevdiğine oy ver. Oylama üç gün sürüyor.', ['PARTICIPANT', 'JUDGE'], day(-2, 16), true),
  announce(open, 'Başvurular açıldı', 'Oyun yapmayı hiç denememiş olman sorun değil. Başvurunu göndermeden önce transkriptini hazırla; gönderdikten sonra değiştiremezsin.', ['APPLICANT'], day(-5, 7), true),
] })
await runAnnouncements()
await db.announcement.create({ data: announce(camp, 'Jam temasını birlikte açıyoruz', 'Tema, jamin ilk dakikasında salondaki ekranda ve panelinde aynı anda görünecek.', ['PARTICIPANT'], day(1, 7)) })
for (const a of await db.announcement.findMany({ where: { sentAt: { not: null } } })) await db.notification.updateMany({ where: { announcementId: a.id }, data: { createdAt: a.publishAt } })

// Paylaşımlar
type Share = { by: { id: string }; shots?: [Shot, number][]; caption: string; at: Date; album?: string; open?: 'EVET' | 'BEKLIYOR'; people?: { id: string }[]; team?: { id: string }; likes?: { id: string }[]; comments?: [{ id: string }, string][]; status?: 'REVIEW' | 'HIDDEN'; note?: string }
async function share(event: { id: string }, albums: Map<string, string>, p: Share) {
  const media = await Promise.all((p.shots ?? []).map(async ([scene, k]) => prepare(`${scene}.jpg`, await shot(scene, k))))
  const file = (kind: 'POST_IMAGE' | 'POST_THUMB', m: { name: string }, f: Awaited<ReturnType<typeof prepare>>['full']) => ({ create: { ownerId: p.by.id, eventId: event.id, kind, originalName: m.name, ...f } })
  return db.post.create({ data: {
    event: { connect: { id: event.id } }, author: { connect: { id: p.by.id } }, ...(p.album && { album: { connect: { id: albums.get(p.album)! } } }),
    caption: p.caption, createdAt: p.at, visibility: p.open ? 'PUBLIC' : 'EVENT', approvedAt: p.open === 'EVET' ? p.at : null, status: p.status, statusNote: p.note,
    media: { create: media.map((m, position) => ({ position, kind: m.kind, width: m.width, height: m.height, file: file('POST_IMAGE', m, m.full), thumb: file('POST_THUMB', m, m.thumb!) })) },
    people: { create: p.people?.map((u) => ({ userId: u.id })) }, teams: { create: p.team && [{ teamId: p.team.id }] },
    likes: { create: p.likes?.map((u) => ({ userId: u.id })) }, comments: { create: p.comments?.map(([u, body], i) => ({ authorId: u.id, body, createdAt: new Date(+p.at + (i + 1) * 600_000) })) },
  } })
}
async function addAlbums(event: { id: string }, titles: string[]) {
  return new Map((await Promise.all(titles.map((title) => db.album.create({ data: { eventId: event.id, title } })))).map((a) => [a.title, a.id]))
}
const ago = (hours: number) => new Date(Date.now() - hours * 3_600_000)
const [g0, g1, g2] = [groups[0]!, groups[1]!, groups[2]!]
const jamAlbums = await addAlbums(jam, ['Tema açılışı', 'Gece çalışması', 'Oyunlardan kareler'])
await share(jam, jamAlbums, { by: organizer, shots: [['sunum', 0], ['ekip', 2]], caption: 'Tema açıklandı: Köklerin altında. İyi üretimler!', at: ago(26), album: 'Tema açılışı', open: 'EVET', likes: [...g0, ...g1, teacher] })
await share(jam, jamAlbums, { by: g0[2]!, shots: [['kagit', 2]], caption: 'Kök çizmeyi önce kâğıtta denedik. Silgi en çok çalışan üyemiz.', at: ago(22), album: 'Tema açılışı', open: 'EVET', team: teams[0]!, likes: [...g1, participant] })
await share(jam, jamAlbums, { by: participant, shots: [['ekran', 0], ['ekran', 1], ['kagit', 1]], caption: 'Kökler artık fareyi takip ediyor, ilk anı parçası da yerinde!', at: ago(11), album: 'Oyunlardan kareler', open: 'EVET', team: teams[0]!, people: g0.filter((u) => u.id !== participant.id).slice(0, 2), likes: [...g0.slice(1), ...g2, organizer, teacher], comments: [[teacher, 'Işığın köke yayılması çok iyi olmuş. Rengi biraz daha koyultmayı deneyin.'], [g1[0]!, 'Bizim mağara oyunuyla aynı evrende geçiyor olabilir :)']] })
await share(jam, jamAlbums, { by: g1[0]!, shots: [['gece', 0]], caption: 'Saat 03.10, yankı nihayet duvardan geri dönüyor.', at: ago(9), album: 'Gece çalışması', open: 'EVET', team: teams[1]!, likes: [...g0, g2[0]!], comments: [[participant, 'Kahve bizden.']] })
await share(jam, jamAlbums, { by: assistant, shots: [['mola', 0]], caption: 'Gece molası. Kurabiyeler hızla azalıyor.', at: ago(8), album: 'Gece çalışması', likes: [...g2, ...g1] })
await share(jam, jamAlbums, { by: g2[1]!, shots: [['ekip', 3]], caption: 'Gece Vardiyası, sabah güneşinde.', at: ago(4), team: teams[2]!, open: 'BEKLIYOR', people: [g2[0]!, g2[2]!], likes: [g0[0]!] })
await share(jam, jamAlbums, { by: g1[2]!, shots: [['atolye', 2]], caption: 'Mağara duvarlarını elle boyuyoruz.', at: ago(3), album: 'Oyunlardan kareler', team: teams[1]!, open: 'BEKLIYOR' })
const asked = await share(jam, jamAlbums, { by: g2[0]!, shots: [['gece', 2]], caption: 'Uykuya direnenler köşesi', at: ago(6), people: [g1[1]!], status: 'REVIEW' })
await db.postReport.create({ data: { postId: asked.id, reporterId: g1[1]!.id, reason: 'PRIVACY', note: 'Bu karede görünmek istemiyorum.', createdAt: ago(5) } })
const noisy = await db.postComment.create({ data: { postId: (await db.post.findFirstOrThrow({ where: { eventId: jam.id, authorId: assistant.id } })).id, authorId: g2[2]!.id, body: 'Ucuz klavye satıyorum, isteyen yazsın', createdAt: ago(7) } })
await db.postReport.create({ data: { postId: noisy.postId, commentId: noisy.id, reporterId: g0[1]!.id, reason: 'SPAM', createdAt: ago(6) } })

const campAlbums = await addAlbums(camp, ['İlk gün', 'Eğitimler'])
await share(camp, campAlbums, { by: organizer, shots: [['ekip', 1]], caption: 'Kampın ilk sabahı.', at: day(-3, 8), album: 'İlk gün', open: 'EVET', likes: attendees.slice(1, 9) })
await share(camp, campAlbums, { by: teacher, shots: [['atolye', 0], ['ekran', 2]], caption: 'İlk sahneler ayağa kalktı.', at: day(-2, 9), album: 'Eğitimler', open: 'EVET', likes: attendees.slice(3, 9), comments: [[participant, 'Sahnemi sonunda kaydedebildim.']] })
await share(camp, campAlbums, { by: attendees[2]!, shots: [['kagit', 0]], caption: 'Karakterimin zıplama planı', at: ago(20), album: 'Eğitimler', likes: attendees.slice(5, 8) })

const oldAlbums = await addAlbums(past, ['Kamp günleri', 'Jam gecesi', 'Ödül töreni'])
const oldTeam = (i: number) => ({ by: oldSquads[i]!.members[0]!, team: oldSquads[i]!.team })
for (const p of [
  { by: organizer, shots: [['sunum', 1]], caption: 'Derinlik temasının açıklandığı an', at: day(-367, 9), album: 'Jam gecesi' },
  { ...oldTeam(0), shots: [['gece', 1]], caption: 'Fener Balığı ışığını burada buldu.', at: day(-366, 22), album: 'Jam gecesi' },
  { ...oldTeam(1), shots: [['ekran', 0]], caption: 'İnci Avı’nın ilk oynanabilir hâli', at: day(-366, 12), album: 'Jam gecesi' },
  { ...oldTeam(2), shots: [['atolye', 1]], caption: 'Batık raflar diziliyor.', at: day(-370, 10), album: 'Kamp günleri' },
  { ...oldTeam(3), shots: [['mola', 1]], caption: 'Mercan Nöbeti molası', at: day(-369, 13), album: 'Kamp günleri' },
  { by: organizer, shots: [['ekip', 0], ['bahce', 0]], caption: 'Bir sonraki bahçede görüşmek üzere!', at: day(-364, 16), album: 'Ödül töreni' },
] satisfies Share[] as Share[]) await share(past, oldAlbums, { ...p, open: 'EVET', likes: students.slice(12, 16 + (p.caption.length % 8)) })
await db.$transaction((tx) => tell(tx, [participant.id], { eventId: jam.id, key: 'demo:yorum', title: `${teacher.name} paylaşımına yorum yaptı`, body: 'Işığın köke yayılması çok iyi olmuş. Rengi biraz daha koyultmayı deneyin.', path: `/panel/paylasim/${jam.id}` }))

// Geçmiş etkinlikler doldurulduktan sonra arşivlenir; arşivdeki kayıt artık değişmez.
await seedResources()
await seedArchive()
console.log('Demo verisi hazır: 7 etkinlik, sentetik başvurular, süren bir kamp ve jam, jüri aşamasında bir jam, iki yıllık arşiv, bütçe, sponsorlar ve 8 demo hesabı.')
await db.$disconnect()
