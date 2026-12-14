-- CreateTable
CREATE TABLE "Student" (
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

-- CreateTable
CREATE TABLE "CurriculumNode" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "code" TEXT NOT NULL,
    "domain" TEXT NOT NULL,
    "gradeLevel" TEXT NOT NULL,
    "chapterName" TEXT NOT NULL,
    "unitName" TEXT NOT NULL,
    "orderIndex" INTEGER NOT NULL,
    "timeMultiplier" REAL NOT NULL DEFAULT 1.0,
    "rootCauseLabel" TEXT
);

-- CreateTable
CREATE TABLE "StudentNodeMastery" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "studentId" TEXT NOT NULL,
    "nodeId" TEXT NOT NULL,
    "masteryScore" REAL NOT NULL DEFAULT 0.5,
    "lastTestedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "StudentNodeMastery_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "StudentNodeMastery_nodeId_fkey" FOREIGN KEY ("nodeId") REFERENCES "CurriculumNode" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Assessment" (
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
    "bufferCount" INTEGER NOT NULL DEFAULT 5,
    "predictedScore" REAL,
    "coreWeightedScore" REAL,
    "bufferScore" REAL,
    "checkedPrereqIds" TEXT,
    "weightSnapshot" TEXT,
    "aiPrescriptionJson" TEXT,
    "prescriptionSource" TEXT,
    "approvalStatus" TEXT NOT NULL DEFAULT 'PENDING',
    "teacherOverrideNote" TEXT,
    "scheduledFor" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Assessment_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Assessment_targetNodeId_fkey" FOREIGN KEY ("targetNodeId") REFERENCES "CurriculumNode" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "QuestionResult" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "assessmentId" TEXT NOT NULL,
    "questionNum" INTEGER NOT NULL,
    "section" TEXT NOT NULL,
    "nodeId" TEXT NOT NULL,
    "difficulty" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'CORRECT',
    CONSTRAINT "QuestionResult_assessmentId_fkey" FOREIGN KEY ("assessmentId") REFERENCES "Assessment" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "QuestionResult_nodeId_fkey" FOREIGN KEY ("nodeId") REFERENCES "CurriculumNode" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "WeaknessQueue" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "studentId" TEXT NOT NULL,
    "nodeId" TEXT NOT NULL,
    "priority" TEXT NOT NULL DEFAULT 'NORMAL',
    "reason" TEXT,
    "resolved" BOOLEAN NOT NULL DEFAULT false,
    "resolvedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "WeaknessQueue_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "WeaknessQueue_nodeId_fkey" FOREIGN KEY ("nodeId") REFERENCES "CurriculumNode" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "TeacherFeedback" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "studentId" TEXT NOT NULL,
    "assessmentId" TEXT,
    "action" TEXT NOT NULL,
    "note" TEXT,
    "diffJson" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "TeacherFeedback_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "TeacherFeedback_assessmentId_fkey" FOREIGN KEY ("assessmentId") REFERENCES "Assessment" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "_Prerequisite" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,
    CONSTRAINT "_Prerequisite_A_fkey" FOREIGN KEY ("A") REFERENCES "CurriculumNode" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "_Prerequisite_B_fkey" FOREIGN KEY ("B") REFERENCES "CurriculumNode" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "CurriculumNode_code_key" ON "CurriculumNode"("code");

-- CreateIndex
CREATE INDEX "CurriculumNode_gradeLevel_idx" ON "CurriculumNode"("gradeLevel");

-- CreateIndex
CREATE UNIQUE INDEX "CurriculumNode_domain_orderIndex_key" ON "CurriculumNode"("domain", "orderIndex");

-- CreateIndex
CREATE UNIQUE INDEX "StudentNodeMastery_studentId_nodeId_key" ON "StudentNodeMastery"("studentId", "nodeId");

-- CreateIndex
CREATE INDEX "Assessment_studentId_createdAt_idx" ON "Assessment"("studentId", "createdAt");

-- CreateIndex
CREATE INDEX "Assessment_scheduledFor_idx" ON "Assessment"("scheduledFor");

-- CreateIndex
CREATE UNIQUE INDEX "QuestionResult_assessmentId_questionNum_key" ON "QuestionResult"("assessmentId", "questionNum");

-- CreateIndex
CREATE INDEX "WeaknessQueue_studentId_resolved_priority_idx" ON "WeaknessQueue"("studentId", "resolved", "priority");

-- CreateIndex
CREATE INDEX "TeacherFeedback_studentId_createdAt_idx" ON "TeacherFeedback"("studentId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "_Prerequisite_AB_unique" ON "_Prerequisite"("A", "B");

-- CreateIndex
CREATE INDEX "_Prerequisite_B_index" ON "_Prerequisite"("B");
