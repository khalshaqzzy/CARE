-- Time for Team: additive tables, enum values and attachment links only.

-- CreateEnum
CREATE TYPE "TftActivity" AS ENUM ('MANAGER_LUNCH', 'CASUAL_TALK', 'JUMAT_BERSIH');

-- CreateEnum
CREATE TYPE "TftRecordKind" AS ENUM ('REPORT', 'EXPLANATION');

-- CreateEnum
CREATE TYPE "TftUnitLevel" AS ENUM ('DEPARTMENT', 'SECTION');

-- CreateEnum
CREATE TYPE "TftShift" AS ENUM ('SIANG', 'MALAM');

-- CreateEnum
CREATE TYPE "TftAssessmentOutcome" AS ENUM ('TERLAKSANA', 'TIDAK_TERLAKSANA', 'PENGECUALIAN');

-- CreateEnum
CREATE TYPE "TftHistoryAction" AS ENUM ('SUBMITTED', 'EDITED', 'DELETED', 'ASSESSED');

-- AlterEnum
ALTER TYPE "AttachmentPurpose" ADD VALUE 'TFT_PHOTO';

-- AlterEnum
ALTER TYPE "NotificationType" ADD VALUE 'TFT_REMINDER';
ALTER TYPE "NotificationType" ADD VALUE 'TFT_REVIEW';

-- AlterTable
ALTER TABLE "Attachment" ADD COLUMN     "tftDraftId" UUID,
ADD COLUMN     "tftRecordId" UUID;

-- CreateTable
CREATE TABLE "TftRecord" (
    "id" UUID NOT NULL,
    "kind" "TftRecordKind" NOT NULL,
    "activity" "TftActivity" NOT NULL,
    "unitLevel" "TftUnitLevel" NOT NULL,
    "unitKey" VARCHAR(80) NOT NULL,
    "organizationUnitId" UUID NOT NULL,
    "sectionName" VARCHAR(200),
    "unitName" VARCHAR(300) NOT NULL,
    "divisionName" VARCHAR(200) NOT NULL,
    "directorate" VARCHAR(200) NOT NULL,
    "organizationSnapshotId" UUID,
    "activityDate" DATE NOT NULL,
    "weekStart" DATE NOT NULL,
    "shift" "TftShift",
    "areaId" VARCHAR(40),
    "areaName" VARCHAR(80),
    "placeId" VARCHAR(80),
    "placeName" VARCHAR(120),
    "summary" VARCHAR(300) NOT NULL DEFAULT '',
    "showSummary" BOOLEAN NOT NULL DEFAULT false,
    "reason" VARCHAR(300),
    "ownerId" UUID NOT NULL,
    "ownerName" VARCHAR(200) NOT NULL,
    "ownerUnitName" VARCHAR(300),
    "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "editedAt" TIMESTAMP(3),
    "version" INTEGER NOT NULL DEFAULT 1,
    "deletedAt" TIMESTAMP(3),
    "deletedById" UUID,
    "deletedByName" VARCHAR(200),
    "deleteReason" VARCHAR(500),

    CONSTRAINT "TftRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TftTopic" (
    "id" UUID NOT NULL,
    "activity" "TftActivity" NOT NULL,
    "name" VARCHAR(50) NOT NULL,
    "nameKey" VARCHAR(50) NOT NULL,
    "approved" BOOLEAN NOT NULL DEFAULT false,
    "sortOrder" INTEGER NOT NULL DEFAULT 1000,
    "createdById" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TftTopic_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TftRecordTopic" (
    "recordId" UUID NOT NULL,
    "topicId" UUID NOT NULL,
    "position" INTEGER NOT NULL,

    CONSTRAINT "TftRecordTopic_pkey" PRIMARY KEY ("recordId","topicId")
);

-- CreateTable
CREATE TABLE "TftAssessment" (
    "id" UUID NOT NULL,
    "recordId" UUID NOT NULL,
    "outcome" "TftAssessmentOutcome" NOT NULL,
    "reason" VARCHAR(300) NOT NULL,
    "actorId" UUID NOT NULL,
    "actorName" VARCHAR(200) NOT NULL,
    "assessedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "supersededAt" TIMESTAMP(3),

    CONSTRAINT "TftAssessment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TftRecordHistory" (
    "id" UUID NOT NULL,
    "recordId" UUID NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actorId" UUID NOT NULL,
    "actorName" VARCHAR(200) NOT NULL,
    "actorAdmin" BOOLEAN NOT NULL DEFAULT false,
    "action" "TftHistoryAction" NOT NULL,
    "changes" JSONB,
    "previous" VARCHAR(80),
    "next" VARCHAR(80),
    "reason" VARCHAR(500),

    CONSTRAINT "TftRecordHistory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TftDraft" (
    "id" UUID NOT NULL,
    "accountId" UUID NOT NULL,
    "key" VARCHAR(120) NOT NULL,
    "payload" JSONB NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TftDraft_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TftLaunchSetting" (
    "id" VARCHAR(40) NOT NULL,
    "open" BOOLEAN NOT NULL DEFAULT false,
    "startDate" DATE,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedById" UUID,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TftLaunchSetting_pkey" PRIMARY KEY ("id")
);

-- Time for Team ships closed, without a start date, until CARE Admin launches it.
INSERT INTO "TftLaunchSetting" ("id", "open", "startDate", "version", "updatedAt")
VALUES ('default', false, NULL, 1, CURRENT_TIMESTAMP);

-- CreateIndex
CREATE INDEX "TftRecord_activity_unitKey_weekStart_idx" ON "TftRecord"("activity", "unitKey", "weekStart");

-- CreateIndex
CREATE INDEX "TftRecord_kind_deletedAt_activityDate_idx" ON "TftRecord"("kind", "deletedAt", "activityDate");

-- CreateIndex
CREATE INDEX "TftRecord_ownerId_submittedAt_idx" ON "TftRecord"("ownerId", "submittedAt");

-- CreateIndex
CREATE INDEX "TftRecord_submittedAt_id_idx" ON "TftRecord"("submittedAt", "id");

-- CreateIndex
CREATE UNIQUE INDEX "TftTopic_activity_nameKey_key" ON "TftTopic"("activity", "nameKey");

-- CreateIndex
CREATE INDEX "TftRecordTopic_topicId_idx" ON "TftRecordTopic"("topicId");

-- CreateIndex
CREATE INDEX "TftAssessment_recordId_supersededAt_idx" ON "TftAssessment"("recordId", "supersededAt");

-- CreateIndex
CREATE INDEX "TftRecordHistory_recordId_at_idx" ON "TftRecordHistory"("recordId", "at");

-- CreateIndex
CREATE INDEX "TftDraft_expiresAt_idx" ON "TftDraft"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "TftDraft_accountId_key_key" ON "TftDraft"("accountId", "key");

-- CreateIndex
CREATE INDEX "Attachment_tftRecordId_idx" ON "Attachment"("tftRecordId");

-- CreateIndex
CREATE INDEX "Attachment_tftDraftId_idx" ON "Attachment"("tftDraftId");

-- AddForeignKey
ALTER TABLE "Attachment" ADD CONSTRAINT "Attachment_tftRecordId_fkey" FOREIGN KEY ("tftRecordId") REFERENCES "TftRecord"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Attachment" ADD CONSTRAINT "Attachment_tftDraftId_fkey" FOREIGN KEY ("tftDraftId") REFERENCES "TftDraft"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TftRecordTopic" ADD CONSTRAINT "TftRecordTopic_recordId_fkey" FOREIGN KEY ("recordId") REFERENCES "TftRecord"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TftRecordTopic" ADD CONSTRAINT "TftRecordTopic_topicId_fkey" FOREIGN KEY ("topicId") REFERENCES "TftTopic"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TftAssessment" ADD CONSTRAINT "TftAssessment_recordId_fkey" FOREIGN KEY ("recordId") REFERENCES "TftRecord"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TftRecordHistory" ADD CONSTRAINT "TftRecordHistory_recordId_fkey" FOREIGN KEY ("recordId") REFERENCES "TftRecord"("id") ON DELETE CASCADE ON UPDATE CASCADE;
