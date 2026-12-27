-- CreateEnum
CREATE TYPE "Audience" AS ENUM ('APPLICANT', 'PARTICIPANT', 'INSTRUCTOR', 'ASSISTANT', 'JUDGE', 'ORGANIZER');

-- CreateEnum
CREATE TYPE "Visibility" AS ENUM ('EVENT', 'PUBLIC');

-- CreateEnum
CREATE TYPE "PostStatus" AS ENUM ('VISIBLE', 'REVIEW', 'HIDDEN');

-- CreateEnum
CREATE TYPE "MediaKind" AS ENUM ('IMAGE', 'VIDEO');

-- CreateEnum
CREATE TYPE "ReportReason" AS ENUM ('PRIVACY', 'OFFENSIVE', 'SPAM', 'OTHER');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "FileKind" ADD VALUE 'POST_IMAGE';
ALTER TYPE "FileKind" ADD VALUE 'POST_THUMB';
ALTER TYPE "FileKind" ADD VALUE 'POST_VIDEO';

-- AlterTable
ALTER TABLE "Event" ADD COLUMN     "mediaApproval" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "reminderHours" INTEGER NOT NULL DEFAULT 24;

-- CreateTable
CREATE TABLE "Announcement" (
    "id" UUID NOT NULL,
    "eventId" UUID NOT NULL,
    "authorId" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "audience" "Audience"[],
    "onEventPage" BOOLEAN NOT NULL DEFAULT false,
    "byMail" BOOLEAN NOT NULL DEFAULT true,
    "publishAt" TIMESTAMPTZ NOT NULL,
    "sentAt" TIMESTAMPTZ,
    "withdrawnAt" TIMESTAMPTZ,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Announcement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Notification" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "eventId" UUID,
    "announcementId" UUID,
    "key" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "path" TEXT,
    "readAt" TIMESTAMPTZ,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MailTemplate" (
    "eventId" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "updatedById" UUID NOT NULL,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "MailTemplate_pkey" PRIMARY KEY ("eventId","key")
);

-- CreateTable
CREATE TABLE "Album" (
    "id" UUID NOT NULL,
    "eventId" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Album_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Post" (
    "id" UUID NOT NULL,
    "eventId" UUID NOT NULL,
    "authorId" UUID NOT NULL,
    "albumId" UUID,
    "caption" TEXT NOT NULL,
    "videoUrl" TEXT,
    "visibility" "Visibility" NOT NULL DEFAULT 'EVENT',
    "status" "PostStatus" NOT NULL DEFAULT 'VISIBLE',
    "approvedAt" TIMESTAMPTZ,
    "clearedAt" TIMESTAMPTZ,
    "statusNote" TEXT,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Post_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PostMedia" (
    "id" UUID NOT NULL,
    "postId" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "kind" "MediaKind" NOT NULL,
    "fileId" UUID NOT NULL,
    "thumbId" UUID,
    "width" INTEGER,
    "height" INTEGER,

    CONSTRAINT "PostMedia_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PostPerson" (
    "postId" UUID NOT NULL,
    "userId" UUID NOT NULL,

    CONSTRAINT "PostPerson_pkey" PRIMARY KEY ("postId","userId")
);

-- CreateTable
CREATE TABLE "PostTeam" (
    "postId" UUID NOT NULL,
    "teamId" UUID NOT NULL,

    CONSTRAINT "PostTeam_pkey" PRIMARY KEY ("postId","teamId")
);

-- CreateTable
CREATE TABLE "PostLike" (
    "postId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PostLike_pkey" PRIMARY KEY ("postId","userId")
);

-- CreateTable
CREATE TABLE "PostComment" (
    "id" UUID NOT NULL,
    "postId" UUID NOT NULL,
    "authorId" UUID NOT NULL,
    "body" TEXT NOT NULL,
    "hiddenAt" TIMESTAMPTZ,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PostComment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PostReport" (
    "id" UUID NOT NULL,
    "postId" UUID NOT NULL,
    "commentId" UUID,
    "reporterId" UUID NOT NULL,
    "reason" "ReportReason" NOT NULL,
    "note" TEXT,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvedAt" TIMESTAMPTZ,
    "resolvedById" UUID,

    CONSTRAINT "PostReport_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Announcement_eventId_publishAt_idx" ON "Announcement"("eventId", "publishAt");

-- CreateIndex
CREATE INDEX "Announcement_sentAt_publishAt_idx" ON "Announcement"("sentAt", "publishAt");

-- CreateIndex
CREATE INDEX "Notification_userId_createdAt_idx" ON "Notification"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "Notification_announcementId_idx" ON "Notification"("announcementId");

-- CreateIndex
CREATE UNIQUE INDEX "Notification_userId_key_key" ON "Notification"("userId", "key");

-- CreateIndex
CREATE UNIQUE INDEX "Album_eventId_title_key" ON "Album"("eventId", "title");

-- CreateIndex
CREATE UNIQUE INDEX "Album_id_eventId_key" ON "Album"("id", "eventId");

-- CreateIndex
CREATE INDEX "Post_eventId_status_createdAt_idx" ON "Post"("eventId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "Post_albumId_idx" ON "Post"("albumId");

-- CreateIndex
CREATE INDEX "Post_authorId_idx" ON "Post"("authorId");

-- CreateIndex
CREATE UNIQUE INDEX "PostMedia_fileId_key" ON "PostMedia"("fileId");

-- CreateIndex
CREATE UNIQUE INDEX "PostMedia_thumbId_key" ON "PostMedia"("thumbId");

-- CreateIndex
CREATE UNIQUE INDEX "PostMedia_postId_position_key" ON "PostMedia"("postId", "position");

-- CreateIndex
CREATE INDEX "PostPerson_userId_idx" ON "PostPerson"("userId");

-- CreateIndex
CREATE INDEX "PostTeam_teamId_idx" ON "PostTeam"("teamId");

-- CreateIndex
CREATE INDEX "PostLike_userId_idx" ON "PostLike"("userId");

-- CreateIndex
CREATE INDEX "PostComment_postId_createdAt_idx" ON "PostComment"("postId", "createdAt");

-- CreateIndex
CREATE INDEX "PostReport_resolvedAt_idx" ON "PostReport"("resolvedAt");

-- CreateIndex
CREATE UNIQUE INDEX "post_report_unique" ON "PostReport"("postId", "commentId", "reporterId") NULLS NOT DISTINCT;

-- AddForeignKey
ALTER TABLE "Announcement" ADD CONSTRAINT "Announcement_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Announcement" ADD CONSTRAINT "Announcement_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_announcementId_fkey" FOREIGN KEY ("announcementId") REFERENCES "Announcement"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MailTemplate" ADD CONSTRAINT "MailTemplate_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MailTemplate" ADD CONSTRAINT "MailTemplate_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Album" ADD CONSTRAINT "Album_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Post" ADD CONSTRAINT "Post_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Post" ADD CONSTRAINT "Post_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Post" ADD CONSTRAINT "Post_albumId_eventId_fkey" FOREIGN KEY ("albumId", "eventId") REFERENCES "Album"("id", "eventId") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PostMedia" ADD CONSTRAINT "PostMedia_postId_fkey" FOREIGN KEY ("postId") REFERENCES "Post"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PostMedia" ADD CONSTRAINT "PostMedia_fileId_fkey" FOREIGN KEY ("fileId") REFERENCES "StoredFile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PostMedia" ADD CONSTRAINT "PostMedia_thumbId_fkey" FOREIGN KEY ("thumbId") REFERENCES "StoredFile"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PostPerson" ADD CONSTRAINT "PostPerson_postId_fkey" FOREIGN KEY ("postId") REFERENCES "Post"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PostPerson" ADD CONSTRAINT "PostPerson_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PostTeam" ADD CONSTRAINT "PostTeam_postId_fkey" FOREIGN KEY ("postId") REFERENCES "Post"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PostTeam" ADD CONSTRAINT "PostTeam_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PostLike" ADD CONSTRAINT "PostLike_postId_fkey" FOREIGN KEY ("postId") REFERENCES "Post"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PostLike" ADD CONSTRAINT "PostLike_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PostComment" ADD CONSTRAINT "PostComment_postId_fkey" FOREIGN KEY ("postId") REFERENCES "Post"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PostComment" ADD CONSTRAINT "PostComment_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PostReport" ADD CONSTRAINT "PostReport_postId_fkey" FOREIGN KEY ("postId") REFERENCES "Post"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PostReport" ADD CONSTRAINT "PostReport_commentId_fkey" FOREIGN KEY ("commentId") REFERENCES "PostComment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PostReport" ADD CONSTRAINT "PostReport_reporterId_fkey" FOREIGN KEY ("reporterId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PostReport" ADD CONSTRAINT "PostReport_resolvedById_fkey" FOREIGN KEY ("resolvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- ───────────── Elle eklenen kurallar ─────────────

ALTER TABLE "Event" ADD CONSTRAINT "event_reminder_range" CHECK ("reminderHours" BETWEEN 0 AND 168);
ALTER TABLE "Announcement" ADD CONSTRAINT "announcement_audience" CHECK (cardinality("audience") > 0);
-- Bildirim yalnızca site içine götürür: "//baska.site" ve "/\baska.site" da dış adrestir.
ALTER TABLE "Notification" ADD CONSTRAINT "notification_path_local" CHECK ("path" IS NULL OR "path" ~ '^/([^/\\]|$)');
ALTER TABLE "PostMedia" ADD CONSTRAINT "post_media_thumb" CHECK (("kind" = 'IMAGE') = ("thumbId" IS NOT NULL));
CREATE INDEX "notification_unread" ON "Notification"("userId") WHERE "readAt" IS NULL;

CREATE FUNCTION announcement_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD."sentAt" IS NOT NULL AND (NEW."title", NEW."body", NEW."audience", NEW."publishAt", NEW."sentAt", NEW."byMail")
     IS DISTINCT FROM (OLD."title", OLD."body", OLD."audience", OLD."publishAt", OLD."sentAt", OLD."byMail") THEN
    RAISE EXCEPTION 'Dağıtılan duyuru değiştirilemez';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "announcement_guard" BEFORE UPDATE ON "Announcement" FOR EACH ROW EXECUTE FUNCTION announcement_guard();

-- Takım etiketi ve bildirilen yorum, paylaşımın kendi etkinliğine ve kendisine ait olmalıdır.
CREATE FUNCTION post_team_check() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "Post" p JOIN "Team" t ON t."eventId" = p."eventId" WHERE p."id" = NEW."postId" AND t."id" = NEW."teamId") THEN
    RAISE EXCEPTION 'Takım bu etkinlikte değil';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "post_team_check" BEFORE INSERT OR UPDATE ON "PostTeam" FOR EACH ROW EXECUTE FUNCTION post_team_check();

CREATE FUNCTION post_report_check() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."commentId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "PostComment" c WHERE c."id" = NEW."commentId" AND c."postId" = NEW."postId") THEN
    RAISE EXCEPTION 'Yorum bu paylaşımda değil';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "post_report_check" BEFORE INSERT OR UPDATE ON "PostReport" FOR EACH ROW EXECUTE FUNCTION post_report_check();
