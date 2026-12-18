-- VAT rate new line items start with, as a fraction. NULL means the app default (23%).
ALTER TABLE "WorkspaceSettings" ADD COLUMN "defaultVatRate" DOUBLE PRECISION;
