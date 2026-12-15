-- AlterTable
ALTER TABLE "Assessment" ADD COLUMN "gradingUndo" TEXT;

-- CreateTable
CREATE TABLE "WeightAdjustment" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "studentId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "before" REAL NOT NULL,
    "after" REAL NOT NULL,
    "sigmaBefore" REAL,
    "sigmaAfter" REAL,
    "reason" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "WeightAdjustment_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "WeightAdjustment_studentId_createdAt_idx" ON "WeightAdjustment"("studentId", "createdAt");
