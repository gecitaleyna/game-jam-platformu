-- CreateEnum
CREATE TYPE "Outcome" AS ENUM ('MAIN', 'RESERVE', 'REJECTED');

-- CreateEnum
CREATE TYPE "InvitationStatus" AS ENUM ('PENDING', 'ACCEPTED', 'DECLINED', 'EXPIRED');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "FileKind" ADD VALUE 'EVENT_LOGO';
ALTER TYPE "FileKind" ADD VALUE 'EVENT_COVER';

-- AlterTable
ALTER TABLE "EmailOutbox" ADD COLUMN     "eventId" UUID;

-- AlterTable
ALTER TABLE "Event" ADD COLUMN     "autoInvite" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "classBonus" INTEGER NOT NULL DEFAULT 5,
ADD COLUMN     "confirmHours" INTEGER NOT NULL DEFAULT 72,
ADD COLUMN     "coverId" UUID,
ADD COLUMN     "listed" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "logoId" UUID,
ADD COLUMN     "priorityClasses" INTEGER[] DEFAULT ARRAY[2, 3]::INTEGER[],
ADD COLUMN     "rejectedBonus" INTEGER NOT NULL DEFAULT 5,
ADD COLUMN     "reserveQuota" INTEGER NOT NULL DEFAULT 8,
ADD COLUMN     "selectionPublishedAt" TIMESTAMPTZ;

-- CreateTable
CREATE TABLE "Criterion" (
    "id" UUID NOT NULL,
    "eventId" UUID NOT NULL,
    "label" TEXT NOT NULL,
    "help" TEXT,
    "weight" INTEGER NOT NULL,
    "position" INTEGER NOT NULL,

    CONSTRAINT "Criterion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Review" (
    "id" UUID NOT NULL,
    "applicationId" UUID NOT NULL,
    "reviewerId" UUID NOT NULL,
    "note" TEXT,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "Review_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReviewScore" (
    "reviewId" UUID NOT NULL,
    "criterionId" UUID NOT NULL,
    "value" INTEGER NOT NULL,

    CONSTRAINT "ReviewScore_pkey" PRIMARY KEY ("reviewId","criterionId")
);

-- CreateTable
CREATE TABLE "Selection" (
    "applicationId" UUID NOT NULL,
    "eventId" UUID NOT NULL,
    "category" "Category" NOT NULL,
    "outcome" "Outcome" NOT NULL,
    "score" DECIMAL(5,2) NOT NULL,
    "rank" INTEGER NOT NULL,
    "manual" BOOLEAN NOT NULL DEFAULT false,
    "reason" TEXT,
    "decidedById" UUID,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "Selection_pkey" PRIMARY KEY ("applicationId")
);

-- CreateTable
CREATE TABLE "Invitation" (
    "id" UUID NOT NULL,
    "applicationId" UUID NOT NULL,
    "eventId" UUID NOT NULL,
    "category" "Category" NOT NULL,
    "status" "InvitationStatus" NOT NULL DEFAULT 'PENDING',
    "round" INTEGER NOT NULL DEFAULT 1,
    "expiresAt" TIMESTAMPTZ NOT NULL,
    "respondedAt" TIMESTAMPTZ,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Invitation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Criterion_eventId_position_idx" ON "Criterion"("eventId", "position");

-- CreateIndex
CREATE UNIQUE INDEX "Review_applicationId_reviewerId_key" ON "Review"("applicationId", "reviewerId");

-- CreateIndex
CREATE INDEX "Selection_eventId_category_outcome_rank_idx" ON "Selection"("eventId", "category", "outcome", "rank");

-- CreateIndex
CREATE UNIQUE INDEX "Invitation_applicationId_key" ON "Invitation"("applicationId");

-- CreateIndex
CREATE INDEX "Invitation_eventId_category_status_idx" ON "Invitation"("eventId", "category", "status");

-- CreateIndex
CREATE INDEX "EmailOutbox_eventId_status_idx" ON "EmailOutbox"("eventId", "status");

-- AddForeignKey
ALTER TABLE "Event" ADD CONSTRAINT "Event_logoId_fkey" FOREIGN KEY ("logoId") REFERENCES "StoredFile"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Event" ADD CONSTRAINT "Event_coverId_fkey" FOREIGN KEY ("coverId") REFERENCES "StoredFile"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Criterion" ADD CONSTRAINT "Criterion_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Review" ADD CONSTRAINT "Review_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "Application"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Review" ADD CONSTRAINT "Review_reviewerId_fkey" FOREIGN KEY ("reviewerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReviewScore" ADD CONSTRAINT "ReviewScore_reviewId_fkey" FOREIGN KEY ("reviewId") REFERENCES "Review"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReviewScore" ADD CONSTRAINT "ReviewScore_criterionId_fkey" FOREIGN KEY ("criterionId") REFERENCES "Criterion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Selection" ADD CONSTRAINT "Selection_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "Application"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Selection" ADD CONSTRAINT "Selection_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Selection" ADD CONSTRAINT "Selection_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invitation" ADD CONSTRAINT "Invitation_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "Application"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invitation" ADD CONSTRAINT "Invitation_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmailOutbox" ADD CONSTRAINT "EmailOutbox_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Prisma şemasında yazılamayan kısıtlar
ALTER TABLE "Criterion" ADD CONSTRAINT "criterion_weight_check" CHECK ("weight" BETWEEN 1 AND 100);
ALTER TABLE "ReviewScore" ADD CONSTRAINT "review_score_check" CHECK ("value" BETWEEN 0 AND 10);
ALTER TABLE "Selection" ADD CONSTRAINT "selection_reason_check"
  CHECK (NOT "manual" OR (length(btrim("reason")) >= 10 AND "decidedById" IS NOT NULL));
ALTER TABLE "Event" ADD CONSTRAINT "event_selection_check" CHECK (
  "classBonus" BETWEEN 0 AND 100 AND "rejectedBonus" BETWEEN 0 AND 100
  AND "reserveQuota" >= 0 AND "confirmHours" BETWEEN 1 AND 720);

-- Son savunma: uygulama kodu hata yapsa bile onaylanan katılım kontenjanı aşamaz.
CREATE FUNCTION check_event_quota() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE quota int; used int;
BEGIN
  IF NEW."status" NOT IN ('PENDING', 'ACCEPTED') THEN RETURN NEW; END IF;
  SELECT CASE NEW."category" WHEN 'PROGRAMMER' THEN "programmerQuota" ELSE "designerQuota" END
    INTO quota FROM "Event" WHERE "id" = NEW."eventId" FOR UPDATE;
  SELECT count(*) INTO used FROM "Invitation"
    WHERE "eventId" = NEW."eventId" AND "category" = NEW."category" AND "id" <> NEW."id"
      AND ("status" = 'ACCEPTED' OR ("status" = 'PENDING' AND "expiresAt" > now()));
  IF used >= quota THEN RAISE EXCEPTION 'kontenjan dolu' USING ERRCODE = 'check_violation'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "invitation_quota" BEFORE INSERT OR UPDATE ON "Invitation"
  FOR EACH ROW EXECUTE FUNCTION check_event_quota();
