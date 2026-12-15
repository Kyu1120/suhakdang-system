-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_WeaknessQueue" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "studentId" TEXT NOT NULL,
    "nodeId" TEXT NOT NULL,
    "priority" TEXT NOT NULL DEFAULT 'NORMAL',
    "reason" TEXT,
    "resolved" BOOLEAN NOT NULL DEFAULT false,
    "resolvedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "queuedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "WeaknessQueue_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "WeaknessQueue_nodeId_fkey" FOREIGN KEY ("nodeId") REFERENCES "CurriculumNode" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
-- 기존 항목은 등록 시각을 복습 순서 기준으로 그대로 쓴다
INSERT INTO "new_WeaknessQueue" ("createdAt", "id", "nodeId", "priority", "reason", "resolved", "resolvedAt", "studentId", "queuedAt") SELECT "createdAt", "id", "nodeId", "priority", "reason", "resolved", "resolvedAt", "studentId", "createdAt" FROM "WeaknessQueue";
DROP TABLE "WeaknessQueue";
ALTER TABLE "new_WeaknessQueue" RENAME TO "WeaknessQueue";
CREATE INDEX "WeaknessQueue_studentId_resolved_priority_idx" ON "WeaknessQueue"("studentId", "resolved", "priority");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
