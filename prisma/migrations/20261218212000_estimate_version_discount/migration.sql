-- A discount on the whole estimate version. Both columns are NULL when there is none.
-- PERCENT: discountValue is 0-100. AMOUNT: discountValue is money off the gross total.
CREATE TYPE "EstimateDiscountType" AS ENUM ('PERCENT', 'AMOUNT');

ALTER TABLE "EstimateVersion"
  ADD COLUMN "discountType" "EstimateDiscountType",
  ADD COLUMN "discountValue" DECIMAL(12,2);
