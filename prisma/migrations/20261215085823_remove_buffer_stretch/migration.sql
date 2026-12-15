-- 버퍼 구간·w_stretch 폐지 (2026-12-15 결정)
-- 1) 이전 시험의 버퍼 문항 기록과 w_stretch 보정 기록을 지운다.
DELETE FROM "QuestionResult" WHERE "section" = 'BUFFER';
DELETE FROM "WeightAdjustment" WHERE "key" = 'wStretch';
-- 2) 이전 채점의 되돌리기 정보에는 버퍼 문항·w_stretch가 들어 있어 더 이상 쓸 수 없다.
UPDATE "Assessment" SET "gradingUndo" = NULL WHERE "gradingUndo" IS NOT NULL;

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
    "scheduledFor" DATETIME,
    "gradedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Assessment_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Assessment_targetNodeId_fkey" FOREIGN KEY ("targetNodeId") REFERENCES "CurriculumNode" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_Assessment" ("actualMinutes", "aiPrescriptionJson", "allocatedMinutes", "approvalStatus", "checkedPrereqIds", "coreCount", "coreWeightedScore", "createdAt", "currentCount", "domain", "gradedAt", "gradingUndo", "id", "predictedScore", "prescriptionSource", "reviewCount", "scheduledFor", "status", "studentId", "targetNodeId", "teacherOverrideNote", "updatedAt", "weightSnapshot") SELECT "actualMinutes", "aiPrescriptionJson", "allocatedMinutes", "approvalStatus", "checkedPrereqIds", "coreCount", "coreWeightedScore", "createdAt", "currentCount", "domain", "gradedAt", "gradingUndo", "id", "predictedScore", "prescriptionSource", "reviewCount", "scheduledFor", "status", "studentId", "targetNodeId", "teacherOverrideNote", "updatedAt", "weightSnapshot" FROM "Assessment";
DROP TABLE "Assessment";
ALTER TABLE "new_Assessment" RENAME TO "Assessment";
CREATE INDEX "Assessment_studentId_createdAt_idx" ON "Assessment"("studentId", "createdAt");
CREATE INDEX "Assessment_scheduledFor_idx" ON "Assessment"("scheduledFor");
CREATE TABLE "new_Student" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "grade" TEXT NOT NULL,
    "algebraNodeId" TEXT,
    "algebraRetryCount" INTEGER NOT NULL DEFAULT 0,
    "geometryNodeId" TEXT,
    "geometryRetryCount" INTEGER NOT NULL DEFAULT 0,
    "statisticsNodeId" TEXT,
    "statisticsRetryCount" INTEGER NOT NULL DEFAULT 0,
    "wConceptAlgebra" REAL NOT NULL DEFAULT 0.5,
    "wConceptGeometry" REAL NOT NULL DEFAULT 0.5,
    "wConceptStatistics" REAL NOT NULL DEFAULT 0.5,
    "wSpeed" REAL NOT NULL DEFAULT 0.5,
    "wCareless" REAL NOT NULL DEFAULT 0.3,
    "wStamina" REAL NOT NULL DEFAULT 0.5,
    "targetMastery" REAL NOT NULL DEFAULT 0.75,
    "maxRetryLimit" INTEGER NOT NULL DEFAULT 2,
    "classMinutes" INTEGER NOT NULL DEFAULT 180,
    "gradingUndoneAt" DATETIME,
    "sigmaConceptAlgebra" REAL NOT NULL DEFAULT 0.8,
    "sigmaConceptGeometry" REAL NOT NULL DEFAULT 0.8,
    "sigmaConceptStatistics" REAL NOT NULL DEFAULT 0.8,
    "sigmaSpeed" REAL NOT NULL DEFAULT 0.8,
    "sigmaCareless" REAL NOT NULL DEFAULT 0.8,
    "sigmaStamina" REAL NOT NULL DEFAULT 0.8,
    "shockStreakAlgebra" INTEGER NOT NULL DEFAULT 0,
    "shockStreakGeometry" INTEGER NOT NULL DEFAULT 0,
    "shockStreakStatistics" INTEGER NOT NULL DEFAULT 0,
    "shockStreakSpeed" INTEGER NOT NULL DEFAULT 0,
    "shockStreakCareless" INTEGER NOT NULL DEFAULT 0,
    "shockStreakStamina" INTEGER NOT NULL DEFAULT 0,
    "intuitionTags" TEXT,
    "intakeNote" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "teacherMemo" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Student_algebraNodeId_fkey" FOREIGN KEY ("algebraNodeId") REFERENCES "CurriculumNode" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Student_geometryNodeId_fkey" FOREIGN KEY ("geometryNodeId") REFERENCES "CurriculumNode" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Student_statisticsNodeId_fkey" FOREIGN KEY ("statisticsNodeId") REFERENCES "CurriculumNode" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_Student" ("algebraNodeId", "algebraRetryCount", "classMinutes", "createdAt", "geometryNodeId", "geometryRetryCount", "grade", "gradingUndoneAt", "id", "intakeNote", "intuitionTags", "isActive", "maxRetryLimit", "name", "shockStreakAlgebra", "shockStreakCareless", "shockStreakGeometry", "shockStreakSpeed", "shockStreakStamina", "shockStreakStatistics", "sigmaCareless", "sigmaConceptAlgebra", "sigmaConceptGeometry", "sigmaConceptStatistics", "sigmaSpeed", "sigmaStamina", "statisticsNodeId", "statisticsRetryCount", "targetMastery", "teacherMemo", "updatedAt", "wCareless", "wConceptAlgebra", "wConceptGeometry", "wConceptStatistics", "wSpeed", "wStamina") SELECT "algebraNodeId", "algebraRetryCount", "classMinutes", "createdAt", "geometryNodeId", "geometryRetryCount", "grade", "gradingUndoneAt", "id", "intakeNote", "intuitionTags", "isActive", "maxRetryLimit", "name", "shockStreakAlgebra", "shockStreakCareless", "shockStreakGeometry", "shockStreakSpeed", "shockStreakStamina", "shockStreakStatistics", "sigmaCareless", "sigmaConceptAlgebra", "sigmaConceptGeometry", "sigmaConceptStatistics", "sigmaSpeed", "sigmaStamina", "statisticsNodeId", "statisticsRetryCount", "targetMastery", "teacherMemo", "updatedAt", "wCareless", "wConceptAlgebra", "wConceptGeometry", "wConceptStatistics", "wSpeed", "wStamina" FROM "Student";
DROP TABLE "Student";
ALTER TABLE "new_Student" RENAME TO "Student";
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

