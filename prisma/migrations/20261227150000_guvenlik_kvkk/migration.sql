-- AlterTable
ALTER TABLE "User" ADD COLUMN "taggable" BOOLEAN NOT NULL DEFAULT true, ADD COLUMN "anonymizedAt" TIMESTAMPTZ;
ALTER TABLE "Application" ADD COLUMN "noticeVersion" INTEGER, ADD COLUMN "transcriptDeletedAt" TIMESTAMPTZ, ADD COLUMN "anonymizedAt" TIMESTAMPTZ;
ALTER TABLE "Event" ADD COLUMN "transcriptKeepMonths" INTEGER NOT NULL DEFAULT 12, ADD COLUMN "personalKeepMonths" INTEGER NOT NULL DEFAULT 36;

-- ── Elle eklenen kurallar ──

-- Transkript, başvurunun geri kalanından uzun saklanamaz.
ALTER TABLE "Event" ADD CONSTRAINT "event_keep_check" CHECK ("transcriptKeepMonths" BETWEEN 1 AND 60 AND "personalKeepMonths" BETWEEN "transcriptKeepMonths" AND 120);

-- Gönderilen başvuru yine eksik olamaz. Yalnızca saklama süresi dolan alanlar, silindiği tarih yazılarak boşalabilir.
ALTER TABLE "Application" DROP CONSTRAINT "application_complete_check";
ALTER TABLE "Application" ADD CONSTRAINT "application_complete_check" CHECK (
  "status" = 'DRAFT' OR "anonymizedAt" IS NOT NULL OR (
    num_nulls("fullName", "studentNo", "phone", "departmentId", "classYear", "gpa", "category", "submittedAt") = 0
    AND num_nulls("transcriptId", "transcriptDeletedAt") <= 1));
-- "Silindi" yazıp veriyi bırakmak mümkün değil.
ALTER TABLE "Application" ADD CONSTRAINT "application_anonymized_check" CHECK (
  "anonymizedAt" IS NULL OR num_nonnulls("fullName", "studentNo", "phone", "gpa", "transcriptId") = 0);
ALTER TABLE "User" ADD CONSTRAINT "user_anonymized_check" CHECK (
  "anonymizedAt" IS NULL OR ("status" = 'DISABLED' AND "passwordHash" IS NULL AND "email" LIKE '%@silindi.invalid'));

-- Denetim kaydı iki yıldan önce hiçbir yolla silinemez.
CREATE FUNCTION forbid_audit_delete() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD."createdAt" < now() - interval '2 years' THEN RETURN OLD; END IF;
  RAISE EXCEPTION 'Denetim kaydı silinemez' USING ERRCODE = 'check_violation';
END $$;
CREATE TRIGGER "audit_keep" BEFORE DELETE ON "AuditLog" FOR EACH ROW EXECUTE FUNCTION forbid_audit_delete();

-- Hesabını silen kişinin adı, değişmez kayıtlarda da silinebilmelidir. Kapı yalnızca silme işleminin
-- açtığı "app.kvkk_silme" ayarıyla ve yalnızca ad alanları için aralanır; sonuçlar yine değiştirilemez.
CREATE OR REPLACE FUNCTION certificate_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND OLD."revokedAt" IS NULL AND NEW."revokedAt" IS NOT NULL
     AND to_jsonb(NEW) - ARRAY['revokedAt', 'revokedById', 'revokeReason'] = to_jsonb(OLD) - ARRAY['revokedAt', 'revokedById', 'revokeReason'] THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND current_setting('app.kvkk_silme', true) = 'on' AND NEW."revokedAt" IS NOT NULL
     AND to_jsonb(NEW) - 'personName' = to_jsonb(OLD) - 'personName' THEN RETURN NEW; END IF;
  RAISE EXCEPTION 'Verilen belge değiştirilemez, yalnızca iptal edilir';
END $$;

CREATE FUNCTION game_version_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND current_setting('app.kvkk_silme', true) = 'on'
     AND to_jsonb(NEW) - 'snapshot' = to_jsonb(OLD) - 'snapshot' AND NEW."snapshot" - 'credits' = OLD."snapshot" - 'credits' THEN RETURN NEW; END IF;
  RAISE EXCEPTION 'Bu kayıt değiştirilemez: %', TG_TABLE_NAME;
END $$;
DROP TRIGGER "game_version_immutable" ON "GameVersion";
CREATE TRIGGER "game_version_immutable" BEFORE UPDATE OR DELETE ON "GameVersion" FOR EACH ROW EXECUTE FUNCTION game_version_guard();
-- Arşiv kuralı da aynı tek duruma izin verir; hangi alanın değişebileceğine yukarıdaki kural bakar.
DROP TRIGGER "archive_guard" ON "GameVersion";
CREATE TRIGGER "archive_guard" BEFORE INSERT OR DELETE ON "GameVersion" FOR EACH ROW EXECUTE FUNCTION archive_guard('game');
CREATE TRIGGER "archive_guard_update" BEFORE UPDATE ON "GameVersion" FOR EACH ROW
  WHEN (current_setting('app.kvkk_silme', true) IS DISTINCT FROM 'on') EXECUTE FUNCTION archive_guard('game');
