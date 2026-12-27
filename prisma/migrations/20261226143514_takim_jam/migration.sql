-- CreateEnum
CREATE TYPE "InputKind" AS ENUM ('WORD', 'COLOR', 'SENTENCE');

-- CreateEnum
CREATE TYPE "DrawMethod" AS ENUM ('BALANCED', 'RANDOM');

-- CreateEnum
CREATE TYPE "TaskStatus" AS ENUM ('TODO', 'DOING', 'DONE');

-- CreateEnum
CREATE TYPE "SupportStatus" AS ENUM ('OPEN', 'CLAIMED', 'RESOLVED');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "FileKind" ADD VALUE 'TEAM_LOGO';
ALTER TYPE "FileKind" ADD VALUE 'DEVLOG_IMAGE';

-- AlterTable
ALTER TABLE "Event" ADD COLUMN     "inputsDue" TIMESTAMPTZ,
ADD COLUMN     "jamRules" TEXT[],
ADD COLUMN     "teamCount" INTEGER NOT NULL DEFAULT 8,
ADD COLUMN     "teamDesigners" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "teamProgrammers" INTEGER NOT NULL DEFAULT 2,
ADD COLUMN     "teamsPublishedAt" TIMESTAMPTZ;

-- CreateTable
CREATE TABLE "InputType" (
    "id" UUID NOT NULL,
    "eventId" UUID NOT NULL,
    "kind" "InputKind" NOT NULL,
    "label" TEXT NOT NULL,
    "count" INTEGER NOT NULL,
    "position" INTEGER NOT NULL,

    CONSTRAINT "InputType_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InputEntry" (
    "typeId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "slot" INTEGER NOT NULL,
    "value" TEXT NOT NULL,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "InputEntry_pkey" PRIMARY KEY ("typeId","userId","slot")
);

-- CreateTable
CREATE TABLE "Team" (
    "id" UUID NOT NULL,
    "eventId" UUID NOT NULL,
    "number" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "profile" TEXT NOT NULL DEFAULT '',
    "repoUrl" TEXT,
    "logoId" UUID,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "Team_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TeamMember" (
    "teamId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "eventId" UUID NOT NULL,
    "category" "Category" NOT NULL,
    "joinedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TeamMember_pkey" PRIMARY KEY ("teamId","userId")
);

-- CreateTable
CREATE TABLE "TeamDraw" (
    "id" UUID NOT NULL,
    "eventId" UUID NOT NULL,
    "number" INTEGER NOT NULL,
    "method" "DrawMethod" NOT NULL,
    "settings" JSONB NOT NULL,
    "result" JSONB NOT NULL,
    "createdById" UUID,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TeamDraw_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TeamChange" (
    "id" UUID NOT NULL,
    "eventId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "actorId" UUID,
    "fromNumber" INTEGER,
    "toNumber" INTEGER,
    "reason" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TeamChange_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "JamTheme" (
    "eventId" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "revealAt" TIMESTAMPTZ NOT NULL,
    "announcedAt" TIMESTAMPTZ,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "JamTheme_pkey" PRIMARY KEY ("eventId")
);

-- CreateTable
CREATE TABLE "JamExtension" (
    "id" UUID NOT NULL,
    "eventId" UUID NOT NULL,
    "beforeEnds" TIMESTAMPTZ NOT NULL,
    "afterEnds" TIMESTAMPTZ NOT NULL,
    "reason" TEXT NOT NULL,
    "actorId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "JamExtension_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TeamTask" (
    "id" UUID NOT NULL,
    "teamId" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "status" "TaskStatus" NOT NULL DEFAULT 'TODO',
    "assigneeId" UUID,
    "createdById" UUID,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "TeamTask_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Devlog" (
    "id" UUID NOT NULL,
    "teamId" UUID NOT NULL,
    "authorId" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "imageId" UUID,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Devlog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SupportRequest" (
    "id" UUID NOT NULL,
    "eventId" UUID NOT NULL,
    "teamId" UUID NOT NULL,
    "createdById" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "status" "SupportStatus" NOT NULL DEFAULT 'OPEN',
    "helperId" UUID,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "claimedAt" TIMESTAMPTZ,
    "resolvedAt" TIMESTAMPTZ,

    CONSTRAINT "SupportRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SupportMessage" (
    "id" UUID NOT NULL,
    "requestId" UUID NOT NULL,
    "authorId" UUID NOT NULL,
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SupportMessage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "InputType_eventId_idx" ON "InputType"("eventId");

-- CreateIndex
CREATE INDEX "InputEntry_userId_idx" ON "InputEntry"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "Team_logoId_key" ON "Team"("logoId");

-- CreateIndex
CREATE UNIQUE INDEX "Team_eventId_number_key" ON "Team"("eventId", "number");

-- CreateIndex
CREATE UNIQUE INDEX "Team_id_eventId_key" ON "Team"("id", "eventId");

-- CreateIndex
CREATE UNIQUE INDEX "TeamMember_eventId_userId_key" ON "TeamMember"("eventId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "TeamDraw_eventId_number_key" ON "TeamDraw"("eventId", "number");

-- CreateIndex
CREATE INDEX "TeamChange_eventId_createdAt_idx" ON "TeamChange"("eventId", "createdAt");

-- CreateIndex
CREATE INDEX "JamExtension_eventId_idx" ON "JamExtension"("eventId");

-- CreateIndex
CREATE INDEX "TeamTask_teamId_status_idx" ON "TeamTask"("teamId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "Devlog_imageId_key" ON "Devlog"("imageId");

-- CreateIndex
CREATE INDEX "Devlog_teamId_createdAt_idx" ON "Devlog"("teamId", "createdAt");

-- CreateIndex
CREATE INDEX "SupportRequest_eventId_status_createdAt_idx" ON "SupportRequest"("eventId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "SupportRequest_teamId_idx" ON "SupportRequest"("teamId");

-- CreateIndex
CREATE INDEX "SupportMessage_requestId_idx" ON "SupportMessage"("requestId");

-- AddForeignKey
ALTER TABLE "InputType" ADD CONSTRAINT "InputType_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InputEntry" ADD CONSTRAINT "InputEntry_typeId_fkey" FOREIGN KEY ("typeId") REFERENCES "InputType"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InputEntry" ADD CONSTRAINT "InputEntry_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Team" ADD CONSTRAINT "Team_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Team" ADD CONSTRAINT "Team_logoId_fkey" FOREIGN KEY ("logoId") REFERENCES "StoredFile"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamMember" ADD CONSTRAINT "TeamMember_teamId_eventId_fkey" FOREIGN KEY ("teamId", "eventId") REFERENCES "Team"("id", "eventId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamMember" ADD CONSTRAINT "TeamMember_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamDraw" ADD CONSTRAINT "TeamDraw_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamDraw" ADD CONSTRAINT "TeamDraw_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamChange" ADD CONSTRAINT "TeamChange_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamChange" ADD CONSTRAINT "TeamChange_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamChange" ADD CONSTRAINT "TeamChange_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JamTheme" ADD CONSTRAINT "JamTheme_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JamExtension" ADD CONSTRAINT "JamExtension_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JamExtension" ADD CONSTRAINT "JamExtension_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamTask" ADD CONSTRAINT "TeamTask_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamTask" ADD CONSTRAINT "TeamTask_assigneeId_fkey" FOREIGN KEY ("assigneeId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamTask" ADD CONSTRAINT "TeamTask_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Devlog" ADD CONSTRAINT "Devlog_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Devlog" ADD CONSTRAINT "Devlog_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Devlog" ADD CONSTRAINT "Devlog_imageId_fkey" FOREIGN KEY ("imageId") REFERENCES "StoredFile"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupportRequest" ADD CONSTRAINT "SupportRequest_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupportRequest" ADD CONSTRAINT "SupportRequest_teamId_eventId_fkey" FOREIGN KEY ("teamId", "eventId") REFERENCES "Team"("id", "eventId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupportRequest" ADD CONSTRAINT "SupportRequest_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupportRequest" ADD CONSTRAINT "SupportRequest_helperId_fkey" FOREIGN KEY ("helperId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupportMessage" ADD CONSTRAINT "SupportMessage_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "SupportRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupportMessage" ADD CONSTRAINT "SupportMessage_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- ───────── Elle eklenen kurallar ─────────
ALTER TABLE "Event" ADD CONSTRAINT "event_team_check" CHECK (
  "teamCount" BETWEEN 1 AND 200 AND "teamProgrammers" BETWEEN 0 AND 20 AND "teamDesigners" BETWEEN 0 AND 20 AND "teamProgrammers" + "teamDesigners" > 0);
ALTER TABLE "InputType" ADD CONSTRAINT "input_type_check" CHECK ("count" BETWEEN 1 AND 10);
ALTER TABLE "InputEntry" ADD CONSTRAINT "input_entry_check" CHECK ("slot" BETWEEN 0 AND 9 AND length("value") BETWEEN 1 AND 300);
ALTER TABLE "TeamChange" ADD CONSTRAINT "team_change_check" CHECK (length(btrim("reason")) >= 5 AND "fromNumber" IS DISTINCT FROM "toNumber");
ALTER TABLE "JamExtension" ADD CONSTRAINT "jam_extension_check" CHECK ("afterEnds" > "beforeEnds" AND length(btrim("reason")) >= 5);
ALTER TABLE "SupportRequest" ADD CONSTRAINT "support_check" CHECK (
  ("status" = 'OPEN') = ("helperId" IS NULL AND "resolvedAt" IS NULL) AND ("status" = 'RESOLVED') = ("resolvedAt" IS NOT NULL));

CREATE TRIGGER "team_draw_immutable" BEFORE UPDATE ON "TeamDraw" FOR EACH ROW EXECUTE FUNCTION forbid_update();
CREATE TRIGGER "team_change_immutable" BEFORE UPDATE ON "TeamChange" FOR EACH ROW EXECUTE FUNCTION forbid_update();
CREATE TRIGGER "jam_extension_immutable" BEFORE UPDATE ON "JamExtension" FOR EACH ROW EXECUTE FUNCTION forbid_update();

-- Takıma yalnızca etkinliğin katılımcısı girebilir.
CREATE FUNCTION check_team_member() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "RoleAssignment" r WHERE r."userId" = NEW."userId" AND r."eventId" = NEW."eventId" AND r."role" = 'PARTICIPANT') THEN
    RAISE EXCEPTION 'Takım üyesi etkinliğin katılımcısı olmalı' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "team_member_check" BEFORE INSERT OR UPDATE ON "TeamMember" FOR EACH ROW EXECUTE FUNCTION check_team_member();

-- Katılımcı rolü hangi yoldan alınırsa alınsın takım erişimi de o anda biter.
CREATE FUNCTION leave_team() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE n int;
BEGIN
  SELECT t."number" INTO n FROM "TeamMember" m JOIN "Team" t ON t."id" = m."teamId" WHERE m."userId" = OLD."userId" AND m."eventId" = OLD."eventId";
  IF FOUND THEN
    DELETE FROM "TeamMember" WHERE "userId" = OLD."userId" AND "eventId" = OLD."eventId";
    INSERT INTO "TeamChange" ("id", "eventId", "userId", "fromNumber", "reason") VALUES (gen_random_uuid(), OLD."eventId", OLD."userId", n, 'Etkinlikten ayrıldı.');
  END IF;
  RETURN OLD;
END $$;
CREATE TRIGGER "participant_left" BEFORE DELETE ON "RoleAssignment" FOR EACH ROW WHEN (OLD."role" = 'PARTICIPANT') EXECUTE FUNCTION leave_team();

-- Takımdan ayrılanın üstündeki görevler sahipsiz kalır, silinmez.
CREATE FUNCTION release_tasks() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE "TeamTask" SET "assigneeId" = NULL WHERE "teamId" = OLD."teamId" AND "assigneeId" = OLD."userId";
  RETURN OLD;
END $$;
CREATE TRIGGER "team_member_left" AFTER DELETE ON "TeamMember" FOR EACH ROW EXECUTE FUNCTION release_tasks();

-- Var olan etkinliklere PDF'deki varsayılan girdiler
INSERT INTO "InputType" ("id", "eventId", "kind", "label", "count", "position")
SELECT gen_random_uuid(), e."id", v.kind::"InputKind", v.label, v.n, v.pos FROM "Event" e,
  (VALUES ('WORD', 'Kavram', 2, 0), ('COLOR', 'Renk', 2, 1), ('SENTENCE', 'Cümle', 1, 2)) AS v(kind, label, n, pos);
