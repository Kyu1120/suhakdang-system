-- AlterTable
ALTER TABLE "Assessment" ADD COLUMN "sheetImportedAt" DATETIME;
ALTER TABLE "Assessment" ADD COLUMN "sheetTitle" TEXT;

-- AlterTable
ALTER TABLE "QuestionResult" ADD COLUMN "typeName" TEXT;
ALTER TABLE "QuestionResult" ADD COLUMN "typeSource" TEXT;
