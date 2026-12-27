# Veri modeli

Bu dosyayı `npm run er` şemadan üretir; elle düzenlenmez. Kaynak: [schema.prisma](../prisma/schema.prisma) ve [göç dosyaları](../prisma/migrations).

83 tablo, 165 yabancı anahtar, 57 benzersizlik kuralı, 63 ek indeks, 47 CHECK kısıtı, 30 tetikleyici.

Tek büyük şema okunamayacağı için konulara bölündü. Bir tablo birden çok bölümde görünebilir. **PK** birincil anahtar, **FK** yabancı anahtar, **UK** benzersiz alandır. `||` bir, `|o` sıfır ya da bir, `o{` sıfır ya da çok demektir. Bölüm dışındaki tabloya giden anahtarlar (çoğunlukla `eventId` ve `userId`) yalnızca alan olarak görünür.

## Mükerrer kaydı engelleyen kurallar

Uygulama kodu önce denetler ve anlaşılır bir ileti verir. Aynı anda gelen isteklerde son sözü veritabanı söyler.

| Tablo | Benzersiz alanlar |
| --- | --- |
| RoleAssignment | (userId, role, eventId) |
| Faq | (eventId, position) |
| Department | (facultyId, name) |
| FormField | (eventId, key) |
| Application | (eventId, userId) |
| ApplicationRevision | (applicationId, number) |
| Review | (applicationId, reviewerId) |
| TrainingStaff | (trainingId, userId) |
| Attendance | (trainingId, userId) |
| PayRate | (eventId, role, userId) |
| Team | (eventId, number), (id, eventId) |
| TeamMember | (eventId, userId) |
| TeamDraw | (eventId, number) |
| Game | (id, eventId), (teamId, eventId) |
| GameVersion | (gameId, number) |
| JuryReview | (gameId, judgeId) |
| Notification | (userId, key) |
| Album | (eventId, title), (id, eventId) |
| PostMedia | (postId, position) |
| PostReport | (postId, commentId, reporterId) |
| SponsorTier | (eventId, name), (id, eventId) |
| Sponsor | (eventId, name) |
| BudgetCategory | (eventId, kind, name), (id, eventId) |
| Workspace | (eventId, name), (id, eventId) |
| WorkspaceTeam | (teamId, eventId) |
| Equipment | (eventId, name), (id, eventId) |

## Kimlik ve yetki

Rol, kişiye etkinlik bazında verilir. Tarayıcıdaki oturum ve bağlantı belirteçlerinin yalnızca özeti saklanır.

```mermaid
erDiagram
  User ||--o{ RoleAssignment : userId
  User ||--o{ Session : userId
  User ||--o{ AuthToken : userId
  User |o--o{ AuditLog : actorId
  User {
    String id PK
    String email UK
    String name
    String passwordHash
    Boolean mustChangePassword
    UserStatus status
    DateTime emailVerifiedAt
    Boolean taggable
    DateTime anonymizedAt
    DateTime createdAt
    DateTime updatedAt
  }
  RoleAssignment {
    String id PK
    String userId FK
    Role role
    String eventId FK
    DateTime createdAt
  }
  Session {
    String id PK
    String tokenHash UK
    String userId FK
    String userAgent
    DateTime createdAt
    DateTime lastSeenAt
    DateTime expiresAt
    DateTime revokedAt
  }
  AuthToken {
    String id PK
    String userId FK
    TokenType type
    String tokenHash UK
    DateTime expiresAt
    DateTime usedAt
    DateTime createdAt
  }
  AuditLog {
    String id PK
    String actorId FK
    String eventId FK
    String action
    String entity
    String entityId
    Json data
    DateTime createdAt
  }
  RateLimit {
    String key PK
    Int count
    DateTime windowEnds
  }
```

## Etkinlik ve başvuru

Başvuru alanları satırdır; yeni soru eklemek şema değişikliği istemez. Her gönderimin değişmez kopyası revizyon tablosunda kalır.

```mermaid
erDiagram
  Event ||--o{ Faq : eventId
  Faculty ||--o{ Department : facultyId
  Event ||--o{ FormField : eventId
  Event ||--o{ Application : eventId
  Department |o--o{ Application : departmentId
  Application ||--o{ ApplicationAnswer : applicationId
  FormField ||--o{ ApplicationAnswer : fieldId
  Application ||--o{ ApplicationRevision : applicationId
  Application ||--o{ CorrectionRequest : applicationId
  Event {
    String id PK
    String slug UK
    String name
    Int year
    String summary
    String description
    String location
    String contactEmail
    String_dizi rules
    EventStatus status
    Int programmerQuota
    Int designerQuota
    DateTime applicationOpens
    DateTime applicationCloses
    DateTime campStarts
    DateTime campEnds
    DateTime jamStarts
    DateTime jamEnds
    DateTime resultsAt
    Int correctionLimit
    Boolean listed
    Int_dizi priorityClasses
    Int classBonus
    Int rejectedBonus
    Int reserveQuota
    Int confirmHours
    Boolean autoInvite
    DateTime selectionPublishedAt
    Int attendanceThreshold
    Int lateAfterMinutes
    Int lateCredit
    Boolean excusedIgnored
    Int teamCount
    Int teamProgrammers
    Int teamDesigners
    DateTime inputsDue
    String_dizi jamRules
    DateTime teamsPublishedAt
    TieRule tieRule
    DateTime voteOpens
    DateTime voteCloses
    DateTime resultsFinalizedAt
    String resultsNote
    DateTime resultsAnnouncedAt
    Int reminderHours
    Boolean mediaApproval
    Boolean certificatesAuto
    String logoId FK
    String coverId FK
    Json theme
    Int transcriptKeepMonths
    Int personalKeepMonths
    DateTime createdAt
    DateTime updatedAt
  }
  Faq {
    String id PK
    String eventId FK
    String question
    String answer
    Int position
  }
  Faculty {
    String id PK
    String name UK
  }
  Department {
    String id PK
    String facultyId FK
    String name
    Boolean active
  }
  FormField {
    String id PK
    String eventId FK
    String key
    String label
    String help
    FieldType type
    Boolean required
    String_dizi options
    Int position
    Boolean active
  }
  Application {
    String id PK
    String eventId FK
    String userId FK
    ApplicationStatus status
    String fullName
    String studentNo
    String phone
    String departmentId FK
    Int classYear
    Decimal gpa
    Category category
    String transcriptId FK, UK
    DateTime submittedAt
    Int noticeVersion
    DateTime transcriptDeletedAt
    DateTime anonymizedAt
    DateTime createdAt
    DateTime updatedAt
  }
  ApplicationAnswer {
    String applicationId PK, FK
    String fieldId PK, FK
    String value
  }
  ApplicationRevision {
    String id PK
    String applicationId FK
    Int number
    Json data
    DateTime createdAt
  }
  CorrectionRequest {
    String id PK
    String applicationId FK
    String reason
    CorrectionStatus status
    String decidedById FK
    String decisionNote
    DateTime decidedAt
    DateTime createdAt
  }
```

## Değerlendirme ve seçim

Puanlar organizatör başına ayrıdır. Liste kaydı, karar anındaki puanı ve sırayı kopyalar.

```mermaid
erDiagram
  Application ||--o{ Review : applicationId
  Review ||--o{ ReviewScore : reviewId
  Criterion ||--o{ ReviewScore : criterionId
  Application ||--o| Selection : applicationId
  Application ||--o{ Invitation : applicationId
  Application {
    String id PK
    String eventId FK
    String userId FK
    ApplicationStatus status
    String fullName
    String studentNo
    String phone
    String departmentId FK
    Int classYear
    Decimal gpa
    Category category
    String transcriptId FK, UK
    DateTime submittedAt
    Int noticeVersion
    DateTime transcriptDeletedAt
    DateTime anonymizedAt
    DateTime createdAt
    DateTime updatedAt
  }
  Criterion {
    String id PK
    String eventId FK
    String label
    String help
    Int weight
    Int position
  }
  Review {
    String id PK
    String applicationId FK
    String reviewerId FK
    String note
    DateTime createdAt
    DateTime updatedAt
  }
  ReviewScore {
    String reviewId PK, FK
    String criterionId PK, FK
    Int value
  }
  Selection {
    String applicationId PK, FK
    String eventId FK
    Category category
    Outcome outcome
    Decimal score
    Int rank
    Boolean manual
    String reason
    String decidedById FK
    DateTime updatedAt
  }
  Invitation {
    String id PK
    String applicationId FK, UK
    String eventId FK
    Category category
    InvitationStatus status
    Int round
    DateTime expiresAt
    DateTime respondedAt
    DateTime createdAt
  }
```

## Eğitim, yoklama ve hakediş

Onaylanan hakediş, o anki tarifeyi kendi satırına kopyalar; tarife sonradan değişse de tutar değişmez.

```mermaid
erDiagram
  Training ||--o{ TrainingStaff : trainingId
  Training ||--o{ TrainingMaterial : trainingId
  Training ||--o{ TrainingQuestion : trainingId
  TrainingQuestion ||--o{ TrainingAnswer : questionId
  Training ||--o{ TrainingRating : trainingId
  Training ||--o{ Attendance : trainingId
  Training ||--o{ AttendanceChange : trainingId
  Training ||--o{ AttendanceCode : trainingId
  TrainingStaff ||--o{ Earning : staffId
  Earning ||--o{ EarningCorrection : earningId
  Training {
    String id PK
    String eventId FK
    String title
    String description
    String location
    DateTime startsAt
    DateTime endsAt
    TrainingStatus status
    Boolean mandatory
    DateTime attendanceClosedAt
    DateTime createdAt
    DateTime updatedAt
  }
  TrainingStaff {
    String id PK
    String trainingId FK
    String userId FK
    TeachingRole role
    Int hourlyKurus
  }
  TrainingMaterial {
    String id PK
    String trainingId FK
    MaterialKind kind
    String title
    String content
    String fileId FK, UK
    String createdById FK
    DateTime createdAt
  }
  TrainingQuestion {
    String id PK
    String trainingId FK
    String authorId FK
    String body
    DateTime createdAt
  }
  TrainingAnswer {
    String id PK
    String questionId FK
    String authorId FK
    String body
    DateTime createdAt
  }
  TrainingRating {
    String trainingId PK, FK
    String userId PK, FK
    Int score
    String comment
    DateTime updatedAt
  }
  Attendance {
    String id PK
    String trainingId FK
    String userId FK
    AttendanceStatus status
    AttendanceMethod method
    String markedById FK
    DateTime createdAt
    DateTime updatedAt
  }
  AttendanceChange {
    String id PK
    String trainingId FK
    String userId FK
    String actorId FK
    AttendanceStatus before
    AttendanceStatus after
    AttendanceMethod method
    String reason
    DateTime createdAt
  }
  AttendanceCode {
    String id PK
    String trainingId FK
    String secret
    DateTime expiresAt
    DateTime closedAt
    String createdById
    DateTime createdAt
  }
  PayRate {
    String id PK
    String eventId FK
    TeachingRole role
    String userId FK
    Int hourlyKurus
  }
  Earning {
    String id PK
    String staffId FK, UK
    Int actualMinutes
    EarningStatus status
    Int approvedMinutes
    Int hourlyKurus
    Int amountKurus
    String approvedById FK
    DateTime approvedAt
    DateTime paidAt
    String paymentNote
    DateTime createdAt
    DateTime updatedAt
  }
  EarningCorrection {
    String id PK
    String earningId FK
    Int beforeMinutes
    Int beforeHourly
    Int beforeAmount
    Int afterMinutes
    Int afterHourly
    Int afterAmount
    String reason
    String actorId FK
    DateTime createdAt
  }
```

## Takım ve jam

Yarışma teması ayrı tablodadır; etkinliği okuyan hiçbir sorgu onu yanlışlıkla getiremez.

```mermaid
erDiagram
  InputType ||--o{ InputEntry : typeId
  Team ||--o{ TeamMember : teamId_eventId
  Team ||--o{ TeamTask : teamId
  Team ||--o{ Devlog : teamId
  Team ||--o{ SupportRequest : teamId_eventId
  SupportRequest ||--o{ SupportMessage : requestId
  InputType {
    String id PK
    String eventId FK
    InputKind kind
    String label
    Int count
    Int position
  }
  InputEntry {
    String typeId PK, FK
    String userId PK, FK
    Int slot PK
    String value
    DateTime updatedAt
  }
  Team {
    String id PK
    String eventId FK
    Int number
    String name
    String profile
    String repoUrl
    String logoId FK, UK
    DateTime createdAt
    DateTime updatedAt
    DateTime lateUntil
    String lateReason
  }
  TeamMember {
    String teamId PK, FK
    String userId PK, FK
    String eventId FK
    Category category
    DateTime joinedAt
  }
  TeamDraw {
    String id PK
    String eventId FK
    Int number
    DrawMethod method
    Json settings
    Json result
    String createdById FK
    DateTime createdAt
  }
  TeamChange {
    String id PK
    String eventId FK
    String userId FK
    String actorId FK
    Int fromNumber
    Int toNumber
    String reason
    DateTime createdAt
  }
  JamTheme {
    String eventId PK, FK
    String title
    String description
    DateTime revealAt
    DateTime announcedAt
    DateTime updatedAt
  }
  JamExtension {
    String id PK
    String eventId FK
    DateTime beforeEnds
    DateTime afterEnds
    String reason
    String actorId FK
    DateTime createdAt
  }
  TeamTask {
    String id PK
    String teamId FK
    String title
    TaskStatus status
    String assigneeId FK
    String createdById FK
    DateTime createdAt
    DateTime updatedAt
  }
  Devlog {
    String id PK
    String teamId FK
    String authorId FK
    String title
    String body
    String imageId FK, UK
    DateTime createdAt
  }
  SupportRequest {
    String id PK
    String eventId FK
    String teamId FK
    String createdById FK
    String title
    String body
    SupportStatus status
    String helperId FK
    DateTime createdAt
    DateTime claimedAt
    DateTime resolvedAt
  }
  SupportMessage {
    String id PK
    String requestId FK
    String authorId FK
    String body
    DateTime createdAt
  }
```

## Oyun teslimi, jüri ve oylar

Her teslim ayrı satırdır ve değişmez. Kesinleşen sonuç, canlı puanlardan ayrı durur.

```mermaid
erDiagram
  Team ||--o{ Game : teamId_eventId
  GameVersion |o--o{ Game : finalVersionId
  Game ||--o{ GameShot : gameId
  Game ||--o{ GameCredit : gameId
  Game ||--o{ GameVersion : gameId
  GameVersion ||--o{ GameAsset : versionId
  Game ||--o{ JuryReview : gameId
  JuryReview ||--o{ JuryScore : reviewId
  JuryCriterion ||--o{ JuryScore : criterionId
  Game ||--o{ Vote : gameId_eventId
  Game ||--o| GameResult : gameId
  JuryCriterion |o--o{ Award : criterionId
  Game |o--o{ Award : gameId
  Award ||--o{ AwardWinner : awardId
  Game ||--o{ AwardWinner : gameId
  Team {
    String id PK
    String eventId FK
    Int number
    String name
    String profile
    String repoUrl
    String logoId FK, UK
    DateTime createdAt
    DateTime updatedAt
    DateTime lateUntil
    String lateReason
  }
  Game {
    String id PK
    String teamId FK, UK
    String eventId FK
    String slug UK
    String title
    String description
    String genre
    String engine
    String_dizi technologies
    String instructions
    String videoUrl
    String repoUrl
    String coverId FK, UK
    String finalVersionId FK, UK
    DateTime publishedAt
    DateTime createdAt
    DateTime updatedAt
  }
  GameShot {
    String id PK
    String gameId FK
    String fileId FK, UK
  }
  GameCredit {
    String gameId PK, FK
    String userId PK, FK
    String name
    String duty
  }
  GameVersion {
    String id PK
    String gameId FK
    Int number
    String notes
    String fileId FK, UK
    String downloadUrl
    Boolean playable
    Json snapshot
    String submittedById FK
    DateTime submittedAt
  }
  GameAsset {
    String versionId PK, FK
    String path PK
    String storageKey UK
    Int size
  }
  JuryCriterion {
    String id PK
    String eventId FK
    String label
    String help
    Int min
    Int max
    Int weight
    Int position
  }
  JuryReview {
    String id PK
    String gameId FK
    String judgeId FK
    JuryStatus status
    String feedback
    DateTime submittedAt
    DateTime updatedAt
  }
  JuryScore {
    String reviewId PK, FK
    String criterionId PK, FK
    Int value
  }
  Vote {
    String eventId PK, FK
    String voterId PK, FK
    String gameId FK
    String ipHash
    DateTime createdAt
    DateTime voidedAt
    String voidReason
  }
  GameResult {
    String gameId PK, FK
    String eventId FK
    Decimal score
    Int rank
    Int votes
    Int judges
  }
  Award {
    String id PK
    String eventId FK
    String name
    AwardKind kind
    Int place
    String criterionId FK
    String gameId FK
    Int position
  }
  AwardWinner {
    String awardId PK, FK
    String gameId PK, FK
  }
```

## İletişim ve paylaşım

E-posta, onu doğuran işlemle aynı anda kuyruğa yazılır; dedupeKey ikinci kez oluşmasını engeller.

```mermaid
erDiagram
  Announcement |o--o{ Notification : announcementId
  Album |o--o{ Post : albumId_eventId
  Post ||--o{ PostMedia : postId
  StoredFile ||--o{ PostMedia : fileId
  StoredFile |o--o{ PostMedia : thumbId
  Post ||--o{ PostPerson : postId
  Post ||--o{ PostTeam : postId
  Post ||--o{ PostLike : postId
  Post ||--o{ PostComment : postId
  Post ||--o{ PostReport : postId
  PostComment |o--o{ PostReport : commentId
  Announcement {
    String id PK
    String eventId FK
    String authorId FK
    String title
    String body
    Audience_dizi audience
    Boolean onEventPage
    Boolean byMail
    DateTime publishAt
    DateTime sentAt
    DateTime withdrawnAt
    DateTime createdAt
  }
  Notification {
    String id PK
    String userId FK
    String eventId FK
    String announcementId FK
    String key
    String title
    String body
    String path
    DateTime readAt
    DateTime createdAt
  }
  MailTemplate {
    String eventId PK, FK
    String key PK
    String subject
    String body
    String updatedById FK
    DateTime updatedAt
  }
  EmailOutbox {
    String id PK
    String eventId FK
    String dedupeKey UK
    String recipient
    String subject
    String body
    EmailStatus status
    Int attempts
    String lastError
    DateTime nextTryAt
    DateTime sentAt
    DateTime createdAt
  }
  Album {
    String id PK
    String eventId FK
    String title
    DateTime createdAt
  }
  Post {
    String id PK
    String eventId FK
    String authorId FK
    String albumId FK
    String caption
    String videoUrl
    Visibility visibility
    PostStatus status
    DateTime approvedAt
    DateTime clearedAt
    String statusNote
    DateTime createdAt
  }
  PostMedia {
    String id PK
    String postId FK
    Int position
    MediaKind kind
    String fileId FK, UK
    String thumbId FK, UK
    Int width
    Int height
  }
  PostPerson {
    String postId PK, FK
    String userId PK, FK
  }
  PostTeam {
    String postId PK, FK
    String teamId PK, FK
  }
  PostLike {
    String postId PK, FK
    String userId PK, FK
    DateTime createdAt
  }
  PostComment {
    String id PK
    String postId FK
    String authorId FK
    String body
    DateTime hiddenAt
    DateTime createdAt
  }
  PostReport {
    String id PK
    String postId FK
    String commentId FK
    String reporterId FK
    ReportReason reason
    String note
    DateTime createdAt
    DateTime resolvedAt
    String resolvedById FK
  }
  StoredFile {
    String id PK
    String ownerId FK
    String eventId FK
    FileKind kind
    String storageKey UK
    String originalName
    String mime
    Int size
    String sha256
    DateTime createdAt
  }
```

## Belge, bütçe ve kaynaklar

Belge verildiği andaki hâliyle saklanır, yalnızca iptal edilebilir.

```mermaid
erDiagram
  SponsorTier ||--o{ Sponsor : tierId_eventId
  Sponsor ||--o{ SponsorSupport : sponsorId
  BudgetCategory ||--o{ BudgetEntry : categoryId_eventId
  Workspace ||--o{ WorkspaceTeam : workspaceId_eventId
  Equipment ||--o{ EquipmentAllocation : equipmentId_eventId
  Workspace |o--o{ EquipmentAllocation : workspaceId_eventId
  CertificateTemplate {
    String eventId PK, FK
    CertificateKind kind PK
    Boolean enabled
    String title
    String body
    Boolean needsAttend
    Boolean needsGame
    Boolean needsWork
    DateTime updatedAt
  }
  CertificateSigner {
    String eventId PK, FK
    Int position PK
    String name
    String title
  }
  Certificate {
    String id PK
    String number UK
    String eventId FK
    String userId FK
    CertificateKind kind
    String awardId FK
    String personName
    String eventName
    String title
    String body
    String accent
    Json signers
    DateTime issuedAt
    String issuedById FK
    DateTime revokedAt
    String revokedById FK
    String revokeReason
  }
  SponsorTier {
    String id PK
    String eventId FK
    String name
    Int position
  }
  Sponsor {
    String id PK
    String eventId FK
    String tierId FK
    String name
    String url
    String logoId FK, UK
    Boolean visible
    DateTime createdAt
  }
  SponsorSupport {
    String id PK
    String sponsorId FK
    SupportKind kind
    String description
    Int amountKurus
    DateTime receivedAt
    DateTime createdAt
  }
  BudgetCategory {
    String id PK
    String eventId FK
    BudgetKind kind
    String name
    Int plannedKurus
    Int position
  }
  BudgetEntry {
    String id PK
    String eventId FK
    String categoryId FK
    String description
    Int amountKurus
    DateTime occurredAt
    String createdById FK
    DateTime createdAt
  }
  Workspace {
    String id PK
    String eventId FK
    String name
    Int capacity
    String note
  }
  WorkspaceTeam {
    String teamId PK, FK
    String workspaceId FK
    String eventId FK
  }
  Equipment {
    String id PK
    String eventId FK
    String name
    String detail
    Int quantity
  }
  EquipmentAllocation {
    String id PK
    String eventId FK
    String equipmentId FK
    String teamId FK
    String workspaceId FK
    Int quantity
    DateTime givenAt
    DateTime returnedAt
  }
  Meal {
    String id PK
    String eventId FK
    String name
    String menu
    String location
    DateTime servesAt
    Int servings
    Int unitKurus
    Int paidKurus
  }
  EventTask {
    String id PK
    String eventId FK
    String title
    String detail
    TaskStatus status
    String assigneeId FK
    DateTime dueAt
    String createdById FK
    DateTime createdAt
    DateTime updatedAt
  }
```
