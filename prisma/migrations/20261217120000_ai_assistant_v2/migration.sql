-- AI assistant v2: proposal lifecycle, tenant scoping and per-turn metrics.

-- CreateEnum
CREATE TYPE "EstimateAiResponseType" AS ENUM ('PATCH', 'ANSWER', 'CLARIFY');

-- CreateEnum
CREATE TYPE "EstimateAiProposalStatus" AS ENUM ('PENDING', 'APPLIED', 'PARTIALLY_APPLIED', 'REJECTED', 'SUPERSEDED', 'STALE', 'UNDONE');

-- AlterTable
ALTER TABLE "EstimateAiMessage" ADD COLUMN     "appliedOperationIndexes" JSONB,
ADD COLUMN     "appliedRevisionId" TEXT,
ADD COLUMN     "feedback" INTEGER,
ADD COLUMN     "inputTokens" INTEGER,
ADD COLUMN     "latencyMs" INTEGER,
ADD COLUMN     "model" TEXT,
ADD COLUMN     "outputTokens" INTEGER,
ADD COLUMN     "promptVersion" TEXT,
ADD COLUMN     "proposalStatus" "EstimateAiProposalStatus",
ADD COLUMN     "repairAttempts" INTEGER,
ADD COLUMN     "resolvedAt" TIMESTAMP(3),
ADD COLUMN     "resolvedByUserId" TEXT,
ADD COLUMN     "responseType" "EstimateAiResponseType",
ADD COLUMN     "userId" TEXT,
ADD COLUMN     "workspaceId" TEXT;

-- Backfill tenant scope from the owning version.
UPDATE "EstimateAiMessage" AS m
SET "workspaceId" = v."workspaceId"
FROM "EstimateVersion" AS v
WHERE m."versionId" = v."id" AND m."workspaceId" IS NULL;

-- Legacy proposals (v1 patch format) become read-only history: they can no longer be approved.
UPDATE "EstimateAiMessage"
SET "responseType" = 'PATCH', "proposalStatus" = 'SUPERSEDED'
WHERE "role" = 'ASSISTANT' AND "proposalJson" IS NOT NULL AND "proposalStatus" IS NULL;

-- CreateIndex
CREATE INDEX "EstimateAiMessage_workspaceId_createdAt_idx" ON "EstimateAiMessage"("workspaceId", "createdAt");

-- CreateIndex
CREATE INDEX "EstimateAiMessage_userId_createdAt_idx" ON "EstimateAiMessage"("userId", "createdAt");
