-- CreateEnum
CREATE TYPE "TrainingStatus" AS ENUM ('PLANNED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "TeachingRole" AS ENUM ('INSTRUCTOR', 'ASSISTANT');

-- CreateEnum
CREATE TYPE "MaterialKind" AS ENUM ('NOTE', 'FILE', 'LINK', 'VIDEO', 'CODE');

-- CreateEnum
CREATE TYPE "AttendanceStatus" AS ENUM ('PRESENT', 'LATE', 'EXCUSED', 'ABSENT');

-- CreateEnum
CREATE TYPE "AttendanceMethod" AS ENUM ('QR', 'MANUAL', 'SYSTEM');

-- CreateEnum
CREATE TYPE "EarningStatus" AS ENUM ('PENDING', 'APPROVED', 'PAID');

-- AlterEnum
ALTER TYPE "FileKind" ADD VALUE 'MATERIAL';

-- AlterTable
ALTER TABLE "Event" ADD COLUMN     "attendanceThreshold" INTEGER NOT NULL DEFAULT 80,
ADD COLUMN     "excusedIgnored" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "lateAfterMinutes" INTEGER NOT NULL DEFAULT 15,
ADD COLUMN     "lateCredit" INTEGER NOT NULL DEFAULT 50;

-- CreateTable
CREATE TABLE "Training" (
    "id" UUID NOT NULL,
    "eventId" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "location" TEXT NOT NULL,
    "startsAt" TIMESTAMPTZ NOT NULL,
    "endsAt" TIMESTAMPTZ NOT NULL,
    "status" "TrainingStatus" NOT NULL DEFAULT 'PLANNED',
    "mandatory" BOOLEAN NOT NULL DEFAULT true,
    "attendanceClosedAt" TIMESTAMPTZ,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "Training_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TrainingStaff" (
    "id" UUID NOT NULL,
    "trainingId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "role" "TeachingRole" NOT NULL,
    "hourlyKurus" INTEGER,

    CONSTRAINT "TrainingStaff_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TrainingMaterial" (
    "id" UUID NOT NULL,
    "trainingId" UUID NOT NULL,
    "kind" "MaterialKind" NOT NULL,
    "title" TEXT NOT NULL,
    "content" TEXT,
    "fileId" UUID,
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TrainingMaterial_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TrainingQuestion" (
    "id" UUID NOT NULL,
    "trainingId" UUID NOT NULL,
    "authorId" UUID NOT NULL,
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TrainingQuestion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TrainingAnswer" (
    "id" UUID NOT NULL,
    "questionId" UUID NOT NULL,
    "authorId" UUID NOT NULL,
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TrainingAnswer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TrainingRating" (
    "trainingId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "score" INTEGER NOT NULL,
    "comment" TEXT,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "TrainingRating_pkey" PRIMARY KEY ("trainingId","userId")
);

-- CreateTable
CREATE TABLE "Attendance" (
    "id" UUID NOT NULL,
    "trainingId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "status" "AttendanceStatus" NOT NULL,
    "method" "AttendanceMethod" NOT NULL,
    "markedById" UUID,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "Attendance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AttendanceChange" (
    "id" UUID NOT NULL,
    "trainingId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "actorId" UUID,
    "before" "AttendanceStatus",
    "after" "AttendanceStatus" NOT NULL,
    "method" "AttendanceMethod" NOT NULL,
    "reason" TEXT,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AttendanceChange_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AttendanceCode" (
    "id" UUID NOT NULL,
    "trainingId" UUID NOT NULL,
    "secret" TEXT NOT NULL,
    "expiresAt" TIMESTAMPTZ NOT NULL,
    "closedAt" TIMESTAMPTZ,
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AttendanceCode_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PayRate" (
    "id" UUID NOT NULL,
    "eventId" UUID NOT NULL,
    "role" "TeachingRole" NOT NULL,
    "userId" UUID,
    "hourlyKurus" INTEGER NOT NULL,

    CONSTRAINT "PayRate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Earning" (
    "id" UUID NOT NULL,
    "staffId" UUID NOT NULL,
    "actualMinutes" INTEGER NOT NULL,
    "status" "EarningStatus" NOT NULL DEFAULT 'PENDING',
    "approvedMinutes" INTEGER,
    "hourlyKurus" INTEGER,
    "amountKurus" INTEGER,
    "approvedById" UUID,
    "approvedAt" TIMESTAMPTZ,
    "paidAt" TIMESTAMPTZ,
    "paymentNote" TEXT,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "Earning_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EarningCorrection" (
    "id" UUID NOT NULL,
    "earningId" UUID NOT NULL,
    "beforeMinutes" INTEGER NOT NULL,
    "beforeHourly" INTEGER NOT NULL,
    "beforeAmount" INTEGER NOT NULL,
    "afterMinutes" INTEGER NOT NULL,
    "afterHourly" INTEGER NOT NULL,
    "afterAmount" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "actorId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT "EarningCorrection_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Training_eventId_startsAt_idx" ON "Training"("eventId", "startsAt");

-- CreateIndex
CREATE INDEX "TrainingStaff_userId_idx" ON "TrainingStaff"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "TrainingStaff_trainingId_userId_key" ON "TrainingStaff"("trainingId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "TrainingMaterial_fileId_key" ON "TrainingMaterial"("fileId");

-- CreateIndex
CREATE INDEX "TrainingMaterial_trainingId_idx" ON "TrainingMaterial"("trainingId");

-- CreateIndex
CREATE INDEX "TrainingQuestion_trainingId_createdAt_idx" ON "TrainingQuestion"("trainingId", "createdAt");

-- CreateIndex
CREATE INDEX "TrainingAnswer_questionId_idx" ON "TrainingAnswer"("questionId");

-- CreateIndex
CREATE INDEX "Attendance_userId_idx" ON "Attendance"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "Attendance_trainingId_userId_key" ON "Attendance"("trainingId", "userId");

-- CreateIndex
CREATE INDEX "AttendanceChange_trainingId_createdAt_idx" ON "AttendanceChange"("trainingId", "createdAt");

-- CreateIndex
CREATE INDEX "AttendanceCode_trainingId_idx" ON "AttendanceCode"("trainingId");

-- CreateIndex
CREATE UNIQUE INDEX "pay_rate_unique" ON "PayRate"("eventId", "role", "userId") NULLS NOT DISTINCT;

-- CreateIndex
CREATE UNIQUE INDEX "Earning_staffId_key" ON "Earning"("staffId");

-- CreateIndex
CREATE INDEX "Earning_status_idx" ON "Earning"("status");

-- CreateIndex
CREATE INDEX "EarningCorrection_earningId_createdAt_idx" ON "EarningCorrection"("earningId", "createdAt");

-- AddForeignKey
ALTER TABLE "Training" ADD CONSTRAINT "Training_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrainingStaff" ADD CONSTRAINT "TrainingStaff_trainingId_fkey" FOREIGN KEY ("trainingId") REFERENCES "Training"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrainingStaff" ADD CONSTRAINT "TrainingStaff_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrainingMaterial" ADD CONSTRAINT "TrainingMaterial_trainingId_fkey" FOREIGN KEY ("trainingId") REFERENCES "Training"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrainingMaterial" ADD CONSTRAINT "TrainingMaterial_fileId_fkey" FOREIGN KEY ("fileId") REFERENCES "StoredFile"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrainingMaterial" ADD CONSTRAINT "TrainingMaterial_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrainingQuestion" ADD CONSTRAINT "TrainingQuestion_trainingId_fkey" FOREIGN KEY ("trainingId") REFERENCES "Training"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrainingQuestion" ADD CONSTRAINT "TrainingQuestion_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrainingAnswer" ADD CONSTRAINT "TrainingAnswer_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "TrainingQuestion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrainingAnswer" ADD CONSTRAINT "TrainingAnswer_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrainingRating" ADD CONSTRAINT "TrainingRating_trainingId_fkey" FOREIGN KEY ("trainingId") REFERENCES "Training"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrainingRating" ADD CONSTRAINT "TrainingRating_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Attendance" ADD CONSTRAINT "Attendance_trainingId_fkey" FOREIGN KEY ("trainingId") REFERENCES "Training"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Attendance" ADD CONSTRAINT "Attendance_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Attendance" ADD CONSTRAINT "Attendance_markedById_fkey" FOREIGN KEY ("markedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AttendanceChange" ADD CONSTRAINT "AttendanceChange_trainingId_fkey" FOREIGN KEY ("trainingId") REFERENCES "Training"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AttendanceChange" ADD CONSTRAINT "AttendanceChange_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AttendanceChange" ADD CONSTRAINT "AttendanceChange_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AttendanceCode" ADD CONSTRAINT "AttendanceCode_trainingId_fkey" FOREIGN KEY ("trainingId") REFERENCES "Training"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayRate" ADD CONSTRAINT "PayRate_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayRate" ADD CONSTRAINT "PayRate_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Earning" ADD CONSTRAINT "Earning_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "TrainingStaff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Earning" ADD CONSTRAINT "Earning_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EarningCorrection" ADD CONSTRAINT "EarningCorrection_earningId_fkey" FOREIGN KEY ("earningId") REFERENCES "Earning"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EarningCorrection" ADD CONSTRAINT "EarningCorrection_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ───────── Elle eklenen kurallar ─────────
ALTER TABLE "Event" ADD CONSTRAINT "event_attendance_check" CHECK (
  "attendanceThreshold" BETWEEN 0 AND 100 AND "lateCredit" BETWEEN 0 AND 100 AND "lateAfterMinutes" BETWEEN 0 AND 240);
ALTER TABLE "Training" ADD CONSTRAINT "training_time_check" CHECK ("endsAt" > "startsAt" AND "endsAt" <= "startsAt" + interval '24 hours');
ALTER TABLE "TrainingStaff" ADD CONSTRAINT "training_staff_rate_check" CHECK ("hourlyKurus" BETWEEN 0 AND 100000000);
ALTER TABLE "PayRate" ADD CONSTRAINT "pay_rate_check" CHECK ("hourlyKurus" BETWEEN 0 AND 100000000);
ALTER TABLE "TrainingRating" ADD CONSTRAINT "training_rating_check" CHECK ("score" BETWEEN 1 AND 5);
ALTER TABLE "TrainingMaterial" ADD CONSTRAINT "training_material_check" CHECK (("kind" = 'FILE') = ("fileId" IS NOT NULL) AND ("kind" = 'FILE' OR "content" IS NOT NULL));
ALTER TABLE "Earning" ADD CONSTRAINT "earning_check" CHECK (
  "actualMinutes" BETWEEN 1 AND 1440
  AND ("status" = 'PENDING' OR ("approvedMinutes" BETWEEN 0 AND 1440 AND "hourlyKurus" >= 0 AND "amountKurus" >= 0 AND "approvedAt" IS NOT NULL))
  AND (("status" = 'PAID') = ("paidAt" IS NOT NULL)));
ALTER TABLE "EarningCorrection" ADD CONSTRAINT "earning_correction_reason_check" CHECK (length(btrim("reason")) >= 10);

-- Yoklama geçmişi ve hakediş düzeltmeleri sonradan değiştirilemez, silinemez.
CREATE TRIGGER "attendance_change_immutable" BEFORE UPDATE OR DELETE ON "AttendanceChange" FOR EACH ROW EXECUTE FUNCTION forbid_update();
CREATE TRIGGER "earning_correction_immutable" BEFORE UPDATE OR DELETE ON "EarningCorrection" FOR EACH ROW EXECUTE FUNCTION forbid_update();

-- xmin, satırı yazan işlemin numarasıdır. Onaylı hakediş, aynı işlemde yazılmış ve yeni değerleri taşıyan bir düzeltme kaydı olmadan değişemez.
CREATE FUNCTION guard_earning() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD."status" = 'PENDING' THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
  END IF;
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'Onaylı hakediş silinemez' USING ERRCODE = 'check_violation'; END IF;
  IF NEW."status" = 'PENDING' OR NEW."staffId" <> OLD."staffId" THEN RAISE EXCEPTION 'Onaylı hakediş geri alınamaz' USING ERRCODE = 'check_violation'; END IF;
  IF (NEW."approvedMinutes", NEW."hourlyKurus", NEW."amountKurus") IS DISTINCT FROM (OLD."approvedMinutes", OLD."hourlyKurus", OLD."amountKurus") THEN
    IF OLD."status" = 'PAID' OR NOT EXISTS (
      SELECT 1 FROM "EarningCorrection" c WHERE c."earningId" = OLD."id" AND c.xmin = pg_current_xact_id()::xid
        AND c."beforeMinutes" = OLD."approvedMinutes" AND c."beforeAmount" = OLD."amountKurus" AND c."beforeHourly" = OLD."hourlyKurus"
        AND c."afterMinutes" = NEW."approvedMinutes" AND c."afterAmount" = NEW."amountKurus" AND c."afterHourly" = NEW."hourlyKurus"
    ) THEN RAISE EXCEPTION 'Onaylı hakediş yalnızca düzeltme kaydıyla değişir' USING ERRCODE = 'check_violation'; END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "earning_guard" BEFORE UPDATE OR DELETE ON "Earning" FOR EACH ROW EXECUTE FUNCTION guard_earning();
