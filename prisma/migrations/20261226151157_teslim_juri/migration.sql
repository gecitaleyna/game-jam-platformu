-- CreateEnum
CREATE TYPE "TieRule" AS ENUM ('CRITERIA', 'VOTES', 'SHARED');

-- CreateEnum
CREATE TYPE "JuryStatus" AS ENUM ('DRAFT', 'SUBMITTED');

-- CreateEnum
CREATE TYPE "AwardKind" AS ENUM ('RANK', 'CRITERION', 'PUBLIC', 'MANUAL');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "FileKind" ADD VALUE 'GAME_COVER';
ALTER TYPE "FileKind" ADD VALUE 'GAME_SHOT';
ALTER TYPE "FileKind" ADD VALUE 'GAME_FILE';

-- AlterTable
ALTER TABLE "Event" ADD COLUMN     "resultsAnnouncedAt" TIMESTAMPTZ,
ADD COLUMN     "resultsFinalizedAt" TIMESTAMPTZ,
ADD COLUMN     "resultsNote" TEXT,
ADD COLUMN     "tieRule" "TieRule" NOT NULL DEFAULT 'CRITERIA',
ADD COLUMN     "voteCloses" TIMESTAMPTZ,
ADD COLUMN     "voteOpens" TIMESTAMPTZ;

-- AlterTable
ALTER TABLE "Team" ADD COLUMN     "lateReason" TEXT,
ADD COLUMN     "lateUntil" TIMESTAMPTZ;

-- CreateTable
CREATE TABLE "Game" (
    "id" UUID NOT NULL,
    "teamId" UUID NOT NULL,
    "eventId" UUID NOT NULL,
    "slug" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "genre" TEXT NOT NULL,
    "engine" TEXT NOT NULL,
    "technologies" TEXT[],
    "instructions" TEXT NOT NULL,
    "videoUrl" TEXT,
    "repoUrl" TEXT,
    "coverId" UUID,
    "finalVersionId" UUID,
    "publishedAt" TIMESTAMPTZ,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "Game_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GameShot" (
    "id" UUID NOT NULL,
    "gameId" UUID NOT NULL,
    "fileId" UUID NOT NULL,

    CONSTRAINT "GameShot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GameCredit" (
    "gameId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "duty" TEXT NOT NULL,

    CONSTRAINT "GameCredit_pkey" PRIMARY KEY ("gameId","userId")
);

-- CreateTable
CREATE TABLE "GameVersion" (
    "id" UUID NOT NULL,
    "gameId" UUID NOT NULL,
    "number" INTEGER NOT NULL,
    "notes" TEXT NOT NULL,
    "fileId" UUID,
    "downloadUrl" TEXT,
    "playable" BOOLEAN NOT NULL DEFAULT false,
    "snapshot" JSONB NOT NULL,
    "submittedById" UUID NOT NULL,
    "submittedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GameVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GameAsset" (
    "versionId" UUID NOT NULL,
    "path" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "size" INTEGER NOT NULL,

    CONSTRAINT "GameAsset_pkey" PRIMARY KEY ("versionId","path")
);

-- CreateTable
CREATE TABLE "JuryCriterion" (
    "id" UUID NOT NULL,
    "eventId" UUID NOT NULL,
    "label" TEXT NOT NULL,
    "help" TEXT,
    "min" INTEGER NOT NULL,
    "max" INTEGER NOT NULL,
    "weight" INTEGER NOT NULL,
    "position" INTEGER NOT NULL,

    CONSTRAINT "JuryCriterion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "JuryReview" (
    "id" UUID NOT NULL,
    "gameId" UUID NOT NULL,
    "judgeId" UUID NOT NULL,
    "status" "JuryStatus" NOT NULL DEFAULT 'DRAFT',
    "feedback" TEXT NOT NULL DEFAULT '',
    "submittedAt" TIMESTAMPTZ,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "JuryReview_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "JuryScore" (
    "reviewId" UUID NOT NULL,
    "criterionId" UUID NOT NULL,
    "value" INTEGER NOT NULL,

    CONSTRAINT "JuryScore_pkey" PRIMARY KEY ("reviewId","criterionId")
);

-- CreateTable
CREATE TABLE "Vote" (
    "eventId" UUID NOT NULL,
    "voterId" UUID NOT NULL,
    "gameId" UUID NOT NULL,
    "ipHash" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "voidedAt" TIMESTAMPTZ,
    "voidReason" TEXT,

    CONSTRAINT "Vote_pkey" PRIMARY KEY ("eventId","voterId")
);

-- CreateTable
CREATE TABLE "GameResult" (
    "gameId" UUID NOT NULL,
    "eventId" UUID NOT NULL,
    "score" DECIMAL(5,2) NOT NULL,
    "rank" INTEGER NOT NULL,
    "votes" INTEGER NOT NULL,
    "judges" INTEGER NOT NULL,

    CONSTRAINT "GameResult_pkey" PRIMARY KEY ("gameId")
);

-- CreateTable
CREATE TABLE "Award" (
    "id" UUID NOT NULL,
    "eventId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "kind" "AwardKind" NOT NULL,
    "place" INTEGER,
    "criterionId" UUID,
    "gameId" UUID,
    "position" INTEGER NOT NULL,

    CONSTRAINT "Award_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AwardWinner" (
    "awardId" UUID NOT NULL,
    "gameId" UUID NOT NULL,

    CONSTRAINT "AwardWinner_pkey" PRIMARY KEY ("awardId","gameId")
);

-- CreateIndex
CREATE UNIQUE INDEX "Game_teamId_key" ON "Game"("teamId");

-- CreateIndex
CREATE UNIQUE INDEX "Game_slug_key" ON "Game"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "Game_coverId_key" ON "Game"("coverId");

-- CreateIndex
CREATE UNIQUE INDEX "Game_finalVersionId_key" ON "Game"("finalVersionId");

-- CreateIndex
CREATE INDEX "Game_eventId_publishedAt_idx" ON "Game"("eventId", "publishedAt");

-- CreateIndex
CREATE UNIQUE INDEX "Game_id_eventId_key" ON "Game"("id", "eventId");

-- CreateIndex
CREATE UNIQUE INDEX "Game_teamId_eventId_key" ON "Game"("teamId", "eventId");

-- CreateIndex
CREATE UNIQUE INDEX "GameShot_fileId_key" ON "GameShot"("fileId");

-- CreateIndex
CREATE INDEX "GameShot_gameId_idx" ON "GameShot"("gameId");

-- CreateIndex
CREATE UNIQUE INDEX "GameVersion_fileId_key" ON "GameVersion"("fileId");

-- CreateIndex
CREATE UNIQUE INDEX "GameVersion_gameId_number_key" ON "GameVersion"("gameId", "number");

-- CreateIndex
CREATE UNIQUE INDEX "GameAsset_storageKey_key" ON "GameAsset"("storageKey");

-- CreateIndex
CREATE INDEX "JuryCriterion_eventId_idx" ON "JuryCriterion"("eventId");

-- CreateIndex
CREATE INDEX "JuryReview_judgeId_idx" ON "JuryReview"("judgeId");

-- CreateIndex
CREATE UNIQUE INDEX "JuryReview_gameId_judgeId_key" ON "JuryReview"("gameId", "judgeId");

-- CreateIndex
CREATE INDEX "Vote_gameId_idx" ON "Vote"("gameId");

-- CreateIndex
CREATE INDEX "GameResult_eventId_rank_idx" ON "GameResult"("eventId", "rank");

-- CreateIndex
CREATE INDEX "Award_eventId_idx" ON "Award"("eventId");

-- AddForeignKey
ALTER TABLE "Game" ADD CONSTRAINT "Game_teamId_eventId_fkey" FOREIGN KEY ("teamId", "eventId") REFERENCES "Team"("id", "eventId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Game" ADD CONSTRAINT "Game_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Game" ADD CONSTRAINT "Game_coverId_fkey" FOREIGN KEY ("coverId") REFERENCES "StoredFile"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Game" ADD CONSTRAINT "Game_finalVersionId_fkey" FOREIGN KEY ("finalVersionId") REFERENCES "GameVersion"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GameShot" ADD CONSTRAINT "GameShot_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "Game"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GameShot" ADD CONSTRAINT "GameShot_fileId_fkey" FOREIGN KEY ("fileId") REFERENCES "StoredFile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GameCredit" ADD CONSTRAINT "GameCredit_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "Game"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GameCredit" ADD CONSTRAINT "GameCredit_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GameVersion" ADD CONSTRAINT "GameVersion_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "Game"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GameVersion" ADD CONSTRAINT "GameVersion_fileId_fkey" FOREIGN KEY ("fileId") REFERENCES "StoredFile"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GameVersion" ADD CONSTRAINT "GameVersion_submittedById_fkey" FOREIGN KEY ("submittedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GameAsset" ADD CONSTRAINT "GameAsset_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "GameVersion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JuryCriterion" ADD CONSTRAINT "JuryCriterion_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JuryReview" ADD CONSTRAINT "JuryReview_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "Game"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JuryReview" ADD CONSTRAINT "JuryReview_judgeId_fkey" FOREIGN KEY ("judgeId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JuryScore" ADD CONSTRAINT "JuryScore_reviewId_fkey" FOREIGN KEY ("reviewId") REFERENCES "JuryReview"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JuryScore" ADD CONSTRAINT "JuryScore_criterionId_fkey" FOREIGN KEY ("criterionId") REFERENCES "JuryCriterion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Vote" ADD CONSTRAINT "Vote_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Vote" ADD CONSTRAINT "Vote_voterId_fkey" FOREIGN KEY ("voterId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Vote" ADD CONSTRAINT "Vote_gameId_eventId_fkey" FOREIGN KEY ("gameId", "eventId") REFERENCES "Game"("id", "eventId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GameResult" ADD CONSTRAINT "GameResult_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "Game"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GameResult" ADD CONSTRAINT "GameResult_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Award" ADD CONSTRAINT "Award_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Award" ADD CONSTRAINT "Award_criterionId_fkey" FOREIGN KEY ("criterionId") REFERENCES "JuryCriterion"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Award" ADD CONSTRAINT "Award_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "Game"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AwardWinner" ADD CONSTRAINT "AwardWinner_awardId_fkey" FOREIGN KEY ("awardId") REFERENCES "Award"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AwardWinner" ADD CONSTRAINT "AwardWinner_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "Game"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- ───────── Elle eklenen kurallar ─────────
ALTER TABLE "Event" ADD CONSTRAINT "event_vote_check" CHECK (
  ("voteOpens" IS NULL) = ("voteCloses" IS NULL) AND ("voteOpens" IS NULL OR ("voteOpens" < "voteCloses" AND "voteCloses" <= "resultsAt")));
ALTER TABLE "Team" ADD CONSTRAINT "team_late_check" CHECK (("lateUntil" IS NULL) = ("lateReason" IS NULL));
ALTER TABLE "GameVersion" ADD CONSTRAINT "game_version_check" CHECK (("fileId" IS NOT NULL OR "downloadUrl" IS NOT NULL) AND ("fileId" IS NOT NULL OR NOT "playable"));
ALTER TABLE "JuryCriterion" ADD CONSTRAINT "jury_criterion_check" CHECK ("min" >= 0 AND "max" > "min" AND "max" <= 100 AND "weight" BETWEEN 1 AND 100);
ALTER TABLE "JuryReview" ADD CONSTRAINT "jury_review_check" CHECK (("status" = 'SUBMITTED') = ("submittedAt" IS NOT NULL));
ALTER TABLE "Vote" ADD CONSTRAINT "vote_void_check" CHECK (("voidedAt" IS NULL) = ("voidReason" IS NULL));
ALTER TABLE "GameResult" ADD CONSTRAINT "game_result_check" CHECK ("score" BETWEEN 0 AND 100 AND "rank" >= 1 AND "votes" >= 0);
ALTER TABLE "Award" ADD CONSTRAINT "award_check" CHECK (("kind" = 'RANK') = ("place" IS NOT NULL) AND ("kind" = 'CRITERION') = ("criterionId" IS NOT NULL) AND ("kind" = 'MANUAL' OR "gameId" IS NULL));

CREATE FUNCTION game_deadline(team uuid) RETURNS timestamptz LANGUAGE sql STABLE AS $$
  SELECT GREATEST(e."jamEnds", t."lateUntil") FROM "Team" t JOIN "Event" e ON e."id" = t."eventId" WHERE t."id" = team $$;

-- Son tarihten sonra sürüm eklenemez; eklenen sürüm hiç değişmez.
CREATE FUNCTION check_game_version() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."submittedAt" > (SELECT game_deadline(g."teamId") FROM "Game" g WHERE g."id" = NEW."gameId") THEN
    RAISE EXCEPTION 'Teslim süresi doldu' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "game_version_deadline" BEFORE INSERT ON "GameVersion" FOR EACH ROW EXECUTE FUNCTION check_game_version();
CREATE TRIGGER "game_version_immutable" BEFORE UPDATE OR DELETE ON "GameVersion" FOR EACH ROW EXECUTE FUNCTION forbid_update();

-- Son tarihten sonra oyun sayfası ve jüriye sunulan sürüm değişmez; yalnızca yayın onayı değişebilir.
CREATE FUNCTION guard_game() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."finalVersionId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "GameVersion" v WHERE v."id" = NEW."finalVersionId" AND v."gameId" = NEW."id") THEN
    RAISE EXCEPTION 'Sürüm bu oyuna ait değil' USING ERRCODE = 'check_violation';
  END IF;
  IF OLD."finalVersionId" IS NOT NULL AND now() > game_deadline(OLD."teamId") AND
    (NEW."title", NEW."slug", NEW."description", NEW."genre", NEW."engine", NEW."technologies", NEW."instructions", NEW."videoUrl", NEW."repoUrl", NEW."coverId", NEW."finalVersionId", NEW."teamId")
    IS DISTINCT FROM
    (OLD."title", OLD."slug", OLD."description", OLD."genre", OLD."engine", OLD."technologies", OLD."instructions", OLD."videoUrl", OLD."repoUrl", OLD."coverId", OLD."finalVersionId", OLD."teamId")
  THEN RAISE EXCEPTION 'Teslim süresi doldu' USING ERRCODE = 'check_violation'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "game_guard" BEFORE UPDATE ON "Game" FOR EACH ROW EXECUTE FUNCTION guard_game();

-- Onaylanan değerlendirme ve puanları kimse değiştiremez, silemez.
CREATE FUNCTION guard_jury_review() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD."status" = 'SUBMITTED' THEN RAISE EXCEPTION 'Onaylanan değerlendirme değiştirilemez' USING ERRCODE = 'check_violation'; END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "jury_review_guard" BEFORE UPDATE OR DELETE ON "JuryReview" FOR EACH ROW EXECUTE FUNCTION guard_jury_review();
CREATE FUNCTION guard_jury_score() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM "JuryReview" r WHERE r."id" = (CASE WHEN TG_OP = 'INSERT' THEN NEW."reviewId" ELSE OLD."reviewId" END) AND r."status" = 'SUBMITTED') THEN
    RAISE EXCEPTION 'Onaylanan değerlendirme değiştirilemez' USING ERRCODE = 'check_violation';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  -- Puan ölçütün aralığında ve aynı etkinliğin ölçütüne ait olmalı.
  IF NOT EXISTS (SELECT 1 FROM "JuryCriterion" c JOIN "JuryReview" r ON r."id" = NEW."reviewId" JOIN "Game" g ON g."id" = r."gameId"
    WHERE c."id" = NEW."criterionId" AND c."eventId" = g."eventId" AND NEW."value" BETWEEN c."min" AND c."max") THEN
    RAISE EXCEPTION 'Puan ölçütün aralığı dışında' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "jury_score_guard" BEFORE INSERT OR UPDATE OR DELETE ON "JuryScore" FOR EACH ROW EXECUTE FUNCTION guard_jury_score();

-- Takım kendi oyununa oy veremez; oy yalnızca yayındaki oyuna verilir.
CREATE FUNCTION check_vote() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."voidedAt" IS NULL AND (
    NOT EXISTS (SELECT 1 FROM "Game" g WHERE g."id" = NEW."gameId" AND g."publishedAt" IS NOT NULL)
    OR EXISTS (SELECT 1 FROM "Game" g JOIN "TeamMember" m ON m."teamId" = g."teamId" WHERE g."id" = NEW."gameId" AND m."userId" = NEW."voterId")
  ) THEN RAISE EXCEPTION 'Bu oyuna oy verilemez' USING ERRCODE = 'check_violation'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "vote_check" BEFORE INSERT OR UPDATE ON "Vote" FOR EACH ROW EXECUTE FUNCTION check_vote();

CREATE TRIGGER "game_result_immutable" BEFORE UPDATE ON "GameResult" FOR EACH ROW EXECUTE FUNCTION forbid_update();

-- Var olan etkinliklere varsayılan ölçüt ve ödüller
INSERT INTO "JuryCriterion" ("id", "eventId", "label", "min", "max", "weight", "position")
SELECT gen_random_uuid(), e."id", v.label, 1, 10, v.w, v.pos FROM "Event" e,
  (VALUES ('Oynanış', 30, 0), ('Temaya uygunluk', 25, 1), ('Görsel ve ses', 20, 2), ('Teknik uygulama', 15, 3), ('Özgünlük', 10, 4)) AS v(label, w, pos);
INSERT INTO "Award" ("id", "eventId", "name", "kind", "place", "position")
SELECT gen_random_uuid(), e."id", v.name, v.kind::"AwardKind", v.place, v.pos FROM "Event" e,
  (VALUES ('Birinci', 'RANK', 1, 0), ('İkinci', 'RANK', 2, 1), ('Üçüncü', 'RANK', 3, 2), ('Halkın favorisi', 'PUBLIC', NULL, 3)) AS v(name, kind, place, pos);
