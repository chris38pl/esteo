-- The contractor can mark a request as "not taking it on" or move it to the archive.
-- Both are separate from "status", which only tracks the AI draft. Nullable columns
-- without a default: no table rewrite, and older code keeps working.
ALTER TABLE "EstimateRequest"
ADD COLUMN "declinedAt" TIMESTAMP(3),
ADD COLUMN "declineReason" TEXT,
ADD COLUMN "archivedAt" TIMESTAMP(3);
