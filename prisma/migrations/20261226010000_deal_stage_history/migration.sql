BEGIN;
-- AlterTable
ALTER TABLE "Deal" ADD COLUMN     "notes" TEXT,
ADD COLUMN     "stageEnteredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- CreateTable
CREATE TABLE "DealStageHistory" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "dealId" TEXT NOT NULL,
    "pipelineId" TEXT NOT NULL,
    "stageId" TEXT,
    "stageName" TEXT NOT NULL,
    "color" TEXT NOT NULL,
    "order" INTEGER NOT NULL,
    "isWon" BOOLEAN NOT NULL,
    "isLost" BOOLEAN NOT NULL,
    "enteredAt" TIMESTAMP(3) NOT NULL,
    "leftAt" TIMESTAMP(3),
    "estimated" BOOLEAN NOT NULL DEFAULT false,
    "changedById" TEXT,

    CONSTRAINT "DealStageHistory_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "DealStageHistory_dealId_enteredAt_idx" ON "DealStageHistory"("dealId", "enteredAt");

-- CreateIndex
CREATE INDEX "DealStageHistory_companyId_pipelineId_stageId_idx" ON "DealStageHistory"("companyId", "pipelineId", "stageId");

-- CreateIndex
CREATE INDEX "DealStageHistory_stageId_idx" ON "DealStageHistory"("stageId");

-- AddForeignKey
ALTER TABLE "DealStageHistory" ADD CONSTRAINT "DealStageHistory_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DealStageHistory" ADD CONSTRAINT "DealStageHistory_dealId_fkey" FOREIGN KEY ("dealId") REFERENCES "Deal"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DealStageHistory" ADD CONSTRAINT "DealStageHistory_stageId_fkey" FOREIGN KEY ("stageId") REFERENCES "PipelineStage"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DealStageHistory" ADD CONSTRAINT "DealStageHistory_changedById_fkey" FOREIGN KEY ("changedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE UNIQUE INDEX "DealStageHistory_one_open" ON "DealStageHistory" ("dealId") WHERE "leftAt" IS NULL;

UPDATE "Deal" SET "stageEnteredAt" = GREATEST("createdAt", COALESCE("closedAt", "updatedAt"));

INSERT INTO "DealStageHistory" ("id","companyId","dealId","pipelineId","stageId","stageName","color","order","isWon","isLost","enteredAt","estimated")
SELECT gen_random_uuid()::text, d."companyId", d.id, d."pipelineId", s.id, s.name, s.color, s."order", s."isWon", s."isLost", d."stageEnteredAt", true
FROM "Deal" d JOIN "PipelineStage" s ON s.id = d."pipelineStageId";
COMMIT;
