-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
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
    "wStretch" REAL NOT NULL DEFAULT 0.2,
    "targetMastery" REAL NOT NULL DEFAULT 0.75,
    "maxRetryLimit" INTEGER NOT NULL DEFAULT 2,
    "classMinutes" INTEGER NOT NULL DEFAULT 180,
    "sigmaConceptAlgebra" REAL NOT NULL DEFAULT 0.8,
    "sigmaConceptGeometry" REAL NOT NULL DEFAULT 0.8,
    "sigmaConceptStatistics" REAL NOT NULL DEFAULT 0.8,
    "sigmaSpeed" REAL NOT NULL DEFAULT 0.8,
    "sigmaCareless" REAL NOT NULL DEFAULT 0.8,
    "sigmaStamina" REAL NOT NULL DEFAULT 0.8,
    "sigmaStretch" REAL NOT NULL DEFAULT 0.8,
    "shockStreakAlgebra" INTEGER NOT NULL DEFAULT 0,
    "shockStreakGeometry" INTEGER NOT NULL DEFAULT 0,
    "shockStreakStatistics" INTEGER NOT NULL DEFAULT 0,
    "shockStreakSpeed" INTEGER NOT NULL DEFAULT 0,
    "shockStreakCareless" INTEGER NOT NULL DEFAULT 0,
    "shockStreakStamina" INTEGER NOT NULL DEFAULT 0,
    "shockStreakStretch" INTEGER NOT NULL DEFAULT 0,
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
INSERT INTO "new_Student" ("algebraNodeId", "algebraRetryCount", "createdAt", "geometryNodeId", "geometryRetryCount", "grade", "id", "intakeNote", "intuitionTags", "isActive", "maxRetryLimit", "name", "shockStreakAlgebra", "shockStreakCareless", "shockStreakGeometry", "shockStreakSpeed", "shockStreakStamina", "shockStreakStatistics", "shockStreakStretch", "sigmaCareless", "sigmaConceptAlgebra", "sigmaConceptGeometry", "sigmaConceptStatistics", "sigmaSpeed", "sigmaStamina", "sigmaStretch", "statisticsNodeId", "statisticsRetryCount", "targetMastery", "teacherMemo", "updatedAt", "wCareless", "wConceptAlgebra", "wConceptGeometry", "wConceptStatistics", "wSpeed", "wStamina", "wStretch") SELECT "algebraNodeId", "algebraRetryCount", "createdAt", "geometryNodeId", "geometryRetryCount", "grade", "id", "intakeNote", "intuitionTags", "isActive", "maxRetryLimit", "name", "shockStreakAlgebra", "shockStreakCareless", "shockStreakGeometry", "shockStreakSpeed", "shockStreakStamina", "shockStreakStatistics", "shockStreakStretch", "sigmaCareless", "sigmaConceptAlgebra", "sigmaConceptGeometry", "sigmaConceptStatistics", "sigmaSpeed", "sigmaStamina", "sigmaStretch", "statisticsNodeId", "statisticsRetryCount", "targetMastery", "teacherMemo", "updatedAt", "wCareless", "wConceptAlgebra", "wConceptGeometry", "wConceptStatistics", "wSpeed", "wStamina", "wStretch" FROM "Student";
DROP TABLE "Student";
ALTER TABLE "new_Student" RENAME TO "Student";
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
