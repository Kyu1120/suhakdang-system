-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Assessment" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "studentId" TEXT NOT NULL,
    "targetNodeId" TEXT NOT NULL,
    "domain" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PRESCRIBED',
    "allocatedMinutes" INTEGER NOT NULL,
    "actualMinutes" INTEGER,
    "coreCount" INTEGER NOT NULL,
    "reviewCount" INTEGER NOT NULL,
    "currentCount" INTEGER NOT NULL,
    "predictedScore" REAL,
    "coreWeightedScore" REAL,
    "checkedPrereqIds" TEXT,
    "weightSnapshot" TEXT,
    "gradingUndo" TEXT,
    "aiPrescriptionJson" TEXT,
    "prescriptionSource" TEXT,
    "approvalStatus" TEXT NOT NULL DEFAULT 'PENDING',
    "teacherOverrideNote" TEXT,
    "sheetTitle" TEXT,
    "sheetImportedAt" DATETIME,
    "reviewMinutes" INTEGER NOT NULL DEFAULT 0,
    "retrySheet" TEXT,
    "scheduledFor" DATETIME,
    "gradedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Assessment_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Assessment_targetNodeId_fkey" FOREIGN KEY ("targetNodeId") REFERENCES "CurriculumNode" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_Assessment" ("actualMinutes", "aiPrescriptionJson", "allocatedMinutes", "approvalStatus", "checkedPrereqIds", "coreCount", "coreWeightedScore", "createdAt", "currentCount", "domain", "gradedAt", "gradingUndo", "id", "predictedScore", "prescriptionSource", "reviewCount", "scheduledFor", "sheetImportedAt", "sheetTitle", "status", "studentId", "targetNodeId", "teacherOverrideNote", "updatedAt", "weightSnapshot") SELECT "actualMinutes", "aiPrescriptionJson", "allocatedMinutes", "approvalStatus", "checkedPrereqIds", "coreCount", "coreWeightedScore", "createdAt", "currentCount", "domain", "gradedAt", "gradingUndo", "id", "predictedScore", "prescriptionSource", "reviewCount", "scheduledFor", "sheetImportedAt", "sheetTitle", "status", "studentId", "targetNodeId", "teacherOverrideNote", "updatedAt", "weightSnapshot" FROM "Assessment";
DROP TABLE "Assessment";
ALTER TABLE "new_Assessment" RENAME TO "Assessment";
CREATE INDEX "Assessment_studentId_createdAt_idx" ON "Assessment"("studentId", "createdAt");
CREATE INDEX "Assessment_scheduledFor_idx" ON "Assessment"("scheduledFor");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
