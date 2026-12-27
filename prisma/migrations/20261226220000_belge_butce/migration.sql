-- CreateEnum
CREATE TYPE "CertificateKind" AS ENUM ('PARTICIPANT', 'INSTRUCTOR', 'ASSISTANT', 'JUDGE', 'AWARD');

-- CreateEnum
CREATE TYPE "SupportKind" AS ENUM ('CASH', 'IN_KIND');

-- CreateEnum
CREATE TYPE "BudgetKind" AS ENUM ('INCOME', 'EXPENSE');

-- AlterEnum
ALTER TYPE "FileKind" ADD VALUE 'SPONSOR_LOGO';

-- AlterTable
ALTER TABLE "Event" ADD COLUMN     "certificatesAuto" BOOLEAN NOT NULL DEFAULT true;

-- CreateTable
CREATE TABLE "CertificateTemplate" (
    "eventId" UUID NOT NULL,
    "kind" "CertificateKind" NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "needsAttend" BOOLEAN NOT NULL DEFAULT false,
    "needsGame" BOOLEAN NOT NULL DEFAULT false,
    "needsWork" BOOLEAN NOT NULL DEFAULT false,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "CertificateTemplate_pkey" PRIMARY KEY ("eventId","kind")
);

-- CreateTable
CREATE TABLE "CertificateSigner" (
    "eventId" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "title" TEXT NOT NULL,

    CONSTRAINT "CertificateSigner_pkey" PRIMARY KEY ("eventId","position")
);

-- CreateTable
CREATE TABLE "Certificate" (
    "id" UUID NOT NULL,
    "number" TEXT NOT NULL,
    "eventId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "kind" "CertificateKind" NOT NULL,
    "awardId" UUID,
    "personName" TEXT NOT NULL,
    "eventName" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "accent" TEXT NOT NULL,
    "signers" JSONB NOT NULL,
    "issuedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "issuedById" UUID,
    "revokedAt" TIMESTAMPTZ,
    "revokedById" UUID,
    "revokeReason" TEXT,

    CONSTRAINT "Certificate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SponsorTier" (
    "id" UUID NOT NULL,
    "eventId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "position" INTEGER NOT NULL,

    CONSTRAINT "SponsorTier_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Sponsor" (
    "id" UUID NOT NULL,
    "eventId" UUID NOT NULL,
    "tierId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "url" TEXT,
    "logoId" UUID,
    "visible" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Sponsor_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SponsorSupport" (
    "id" UUID NOT NULL,
    "sponsorId" UUID NOT NULL,
    "kind" "SupportKind" NOT NULL,
    "description" TEXT NOT NULL,
    "amountKurus" INTEGER,
    "receivedAt" TIMESTAMPTZ,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SponsorSupport_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BudgetCategory" (
    "id" UUID NOT NULL,
    "eventId" UUID NOT NULL,
    "kind" "BudgetKind" NOT NULL,
    "name" TEXT NOT NULL,
    "plannedKurus" INTEGER NOT NULL DEFAULT 0,
    "position" INTEGER NOT NULL,

    CONSTRAINT "BudgetCategory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BudgetEntry" (
    "id" UUID NOT NULL,
    "eventId" UUID NOT NULL,
    "categoryId" UUID NOT NULL,
    "description" TEXT NOT NULL,
    "amountKurus" INTEGER NOT NULL,
    "occurredAt" TIMESTAMPTZ NOT NULL,
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BudgetEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Workspace" (
    "id" UUID NOT NULL,
    "eventId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "capacity" INTEGER NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',

    CONSTRAINT "Workspace_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkspaceTeam" (
    "teamId" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "eventId" UUID NOT NULL,

    CONSTRAINT "WorkspaceTeam_pkey" PRIMARY KEY ("teamId")
);

-- CreateTable
CREATE TABLE "Equipment" (
    "id" UUID NOT NULL,
    "eventId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "detail" TEXT NOT NULL DEFAULT '',
    "quantity" INTEGER NOT NULL,

    CONSTRAINT "Equipment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EquipmentAllocation" (
    "id" UUID NOT NULL,
    "eventId" UUID NOT NULL,
    "equipmentId" UUID NOT NULL,
    "teamId" UUID,
    "workspaceId" UUID,
    "quantity" INTEGER NOT NULL,
    "givenAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "returnedAt" TIMESTAMPTZ,

    CONSTRAINT "EquipmentAllocation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Meal" (
    "id" UUID NOT NULL,
    "eventId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "menu" TEXT NOT NULL DEFAULT '',
    "location" TEXT NOT NULL,
    "servesAt" TIMESTAMPTZ NOT NULL,
    "servings" INTEGER NOT NULL,
    "unitKurus" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "Meal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EventTask" (
    "id" UUID NOT NULL,
    "eventId" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "detail" TEXT NOT NULL DEFAULT '',
    "status" "TaskStatus" NOT NULL DEFAULT 'TODO',
    "assigneeId" UUID,
    "dueAt" TIMESTAMPTZ,
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "EventTask_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Certificate_number_key" ON "Certificate"("number");

-- CreateIndex
CREATE INDEX "Certificate_eventId_kind_idx" ON "Certificate"("eventId", "kind");

-- CreateIndex
CREATE INDEX "Certificate_userId_idx" ON "Certificate"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "SponsorTier_eventId_name_key" ON "SponsorTier"("eventId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "SponsorTier_id_eventId_key" ON "SponsorTier"("id", "eventId");

-- CreateIndex
CREATE UNIQUE INDEX "Sponsor_logoId_key" ON "Sponsor"("logoId");

-- CreateIndex
CREATE UNIQUE INDEX "Sponsor_eventId_name_key" ON "Sponsor"("eventId", "name");

-- CreateIndex
CREATE INDEX "SponsorSupport_sponsorId_idx" ON "SponsorSupport"("sponsorId");

-- CreateIndex
CREATE UNIQUE INDEX "BudgetCategory_eventId_kind_name_key" ON "BudgetCategory"("eventId", "kind", "name");

-- CreateIndex
CREATE UNIQUE INDEX "BudgetCategory_id_eventId_key" ON "BudgetCategory"("id", "eventId");

-- CreateIndex
CREATE INDEX "BudgetEntry_eventId_occurredAt_idx" ON "BudgetEntry"("eventId", "occurredAt");

-- CreateIndex
CREATE UNIQUE INDEX "Workspace_eventId_name_key" ON "Workspace"("eventId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "Workspace_id_eventId_key" ON "Workspace"("id", "eventId");

-- CreateIndex
CREATE INDEX "WorkspaceTeam_workspaceId_idx" ON "WorkspaceTeam"("workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "WorkspaceTeam_teamId_eventId_key" ON "WorkspaceTeam"("teamId", "eventId");

-- CreateIndex
CREATE UNIQUE INDEX "Equipment_eventId_name_key" ON "Equipment"("eventId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "Equipment_id_eventId_key" ON "Equipment"("id", "eventId");

-- CreateIndex
CREATE INDEX "EquipmentAllocation_equipmentId_returnedAt_idx" ON "EquipmentAllocation"("equipmentId", "returnedAt");

-- CreateIndex
CREATE INDEX "Meal_eventId_servesAt_idx" ON "Meal"("eventId", "servesAt");

-- CreateIndex
CREATE INDEX "EventTask_eventId_status_idx" ON "EventTask"("eventId", "status");

-- CreateIndex
CREATE INDEX "EventTask_assigneeId_status_idx" ON "EventTask"("assigneeId", "status");

-- AddForeignKey
ALTER TABLE "CertificateTemplate" ADD CONSTRAINT "CertificateTemplate_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CertificateSigner" ADD CONSTRAINT "CertificateSigner_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Certificate" ADD CONSTRAINT "Certificate_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Certificate" ADD CONSTRAINT "Certificate_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Certificate" ADD CONSTRAINT "Certificate_awardId_fkey" FOREIGN KEY ("awardId") REFERENCES "Award"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Certificate" ADD CONSTRAINT "Certificate_issuedById_fkey" FOREIGN KEY ("issuedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Certificate" ADD CONSTRAINT "Certificate_revokedById_fkey" FOREIGN KEY ("revokedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SponsorTier" ADD CONSTRAINT "SponsorTier_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Sponsor" ADD CONSTRAINT "Sponsor_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Sponsor" ADD CONSTRAINT "Sponsor_tierId_eventId_fkey" FOREIGN KEY ("tierId", "eventId") REFERENCES "SponsorTier"("id", "eventId") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Sponsor" ADD CONSTRAINT "Sponsor_logoId_fkey" FOREIGN KEY ("logoId") REFERENCES "StoredFile"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SponsorSupport" ADD CONSTRAINT "SponsorSupport_sponsorId_fkey" FOREIGN KEY ("sponsorId") REFERENCES "Sponsor"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BudgetCategory" ADD CONSTRAINT "BudgetCategory_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BudgetEntry" ADD CONSTRAINT "BudgetEntry_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BudgetEntry" ADD CONSTRAINT "BudgetEntry_categoryId_eventId_fkey" FOREIGN KEY ("categoryId", "eventId") REFERENCES "BudgetCategory"("id", "eventId") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BudgetEntry" ADD CONSTRAINT "BudgetEntry_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Workspace" ADD CONSTRAINT "Workspace_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkspaceTeam" ADD CONSTRAINT "WorkspaceTeam_teamId_eventId_fkey" FOREIGN KEY ("teamId", "eventId") REFERENCES "Team"("id", "eventId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkspaceTeam" ADD CONSTRAINT "WorkspaceTeam_workspaceId_eventId_fkey" FOREIGN KEY ("workspaceId", "eventId") REFERENCES "Workspace"("id", "eventId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Equipment" ADD CONSTRAINT "Equipment_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EquipmentAllocation" ADD CONSTRAINT "EquipmentAllocation_equipmentId_eventId_fkey" FOREIGN KEY ("equipmentId", "eventId") REFERENCES "Equipment"("id", "eventId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EquipmentAllocation" ADD CONSTRAINT "EquipmentAllocation_teamId_eventId_fkey" FOREIGN KEY ("teamId", "eventId") REFERENCES "Team"("id", "eventId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EquipmentAllocation" ADD CONSTRAINT "EquipmentAllocation_workspaceId_eventId_fkey" FOREIGN KEY ("workspaceId", "eventId") REFERENCES "Workspace"("id", "eventId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Meal" ADD CONSTRAINT "Meal_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventTask" ADD CONSTRAINT "EventTask_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventTask" ADD CONSTRAINT "EventTask_assigneeId_fkey" FOREIGN KEY ("assigneeId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventTask" ADD CONSTRAINT "EventTask_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- ── Elle eklenen kurallar ──

-- Geçerli aynı belge bir kez verilir; iptal edilen belge kayıtta kalır ve yenisine engel olmaz.
CREATE UNIQUE INDEX "certificate_active_unique" ON "Certificate" ("eventId", "userId", "kind", "awardId") NULLS NOT DISTINCT WHERE "revokedAt" IS NULL;
ALTER TABLE "Certificate" ADD CONSTRAINT "certificate_award_check" CHECK (("kind" = 'AWARD') = ("awardId" IS NOT NULL));
ALTER TABLE "Certificate" ADD CONSTRAINT "certificate_revoke_check" CHECK (num_nulls("revokedAt", "revokedById", "revokeReason") IN (0, 3));

CREATE FUNCTION certificate_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND OLD."revokedAt" IS NULL AND NEW."revokedAt" IS NOT NULL
     AND to_jsonb(NEW) - ARRAY['revokedAt', 'revokedById', 'revokeReason'] = to_jsonb(OLD) - ARRAY['revokedAt', 'revokedById', 'revokeReason'] THEN RETURN NEW; END IF;
  RAISE EXCEPTION 'Verilen belge değiştirilemez, yalnızca iptal edilir';
END $$;
CREATE TRIGGER "certificate_guard" BEFORE UPDATE OR DELETE ON "Certificate" FOR EACH ROW EXECUTE FUNCTION certificate_guard();

ALTER TABLE "SponsorSupport" ADD CONSTRAINT "support_amount_check" CHECK ("amountKurus" > 0 OR ("amountKurus" IS NULL AND "kind" = 'IN_KIND'));
ALTER TABLE "BudgetCategory" ADD CONSTRAINT "budget_plan_check" CHECK ("plannedKurus" >= 0);
ALTER TABLE "BudgetEntry" ADD CONSTRAINT "budget_amount_check" CHECK ("amountKurus" > 0);
ALTER TABLE "Workspace" ADD CONSTRAINT "workspace_capacity_check" CHECK ("capacity" > 0);
ALTER TABLE "Equipment" ADD CONSTRAINT "equipment_quantity_check" CHECK ("quantity" > 0);
ALTER TABLE "Meal" ADD CONSTRAINT "meal_check" CHECK ("servings" > 0 AND "unitKurus" >= 0);
ALTER TABLE "EquipmentAllocation" ADD CONSTRAINT "allocation_check" CHECK ("quantity" > 0 AND num_nonnulls("teamId", "workspaceId") = 1);

-- Ekipman satırı kilitlenir; aynı anda gelen iki tahsis eldeki adedi aşamaz.
CREATE FUNCTION check_equipment() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE stock int; used int; item uuid;
BEGIN
  IF TG_TABLE_NAME = 'Equipment' THEN item := NEW."id"; stock := NEW."quantity";
  ELSE
    item := NEW."equipmentId";
    SELECT "quantity" INTO stock FROM "Equipment" WHERE "id" = item FOR UPDATE;
  END IF;
  SELECT coalesce(sum("quantity"), 0) INTO used FROM "EquipmentAllocation" WHERE "equipmentId" = item AND "returnedAt" IS NULL;
  IF used > stock THEN RAISE EXCEPTION 'Dağıtılan ekipman eldeki adedi aşıyor'; END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER "allocation_stock" AFTER INSERT OR UPDATE ON "EquipmentAllocation" FOR EACH ROW EXECUTE FUNCTION check_equipment();
CREATE TRIGGER "equipment_stock" AFTER UPDATE OF "quantity" ON "Equipment" FOR EACH ROW EXECUTE FUNCTION check_equipment();

-- Eski etkinliklerin sayfa düzenine sponsor bölümü iletişimden önce eklenir.
UPDATE "Event" SET "theme" = jsonb_set("theme", '{sections}', ("theme"->'sections') - 'iletisim' || '["sponsorlar"]'::jsonb || CASE WHEN "theme"->'sections' ? 'iletisim' THEN '["iletisim"]'::jsonb ELSE '[]'::jsonb END)
WHERE jsonb_typeof("theme"->'sections') = 'array' AND NOT "theme"->'sections' ? 'sponsorlar';
