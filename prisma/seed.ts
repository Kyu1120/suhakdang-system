import { PrismaClient } from "@prisma/client";
import { DomainSchema, type Domain } from "../src/lib/domain";
import { CURRICULUM } from "./seed-data/curriculum";

const prisma = new PrismaClient();

/** 시드 데이터 무결성 검사: code 중복, domain 값, 선수 단원 존재 및 순서(앞 단원만 참조) */
function validate() {
  const seen = new Map<string, number>();
  CURRICULUM.forEach((node, i) => {
    DomainSchema.parse(node.domain);
    if (seen.has(node.code)) throw new Error(`중복 code: ${node.code}`);
    if (node.timeMultiplier <= 0) throw new Error(`timeMultiplier 오류: ${node.code}`);
    for (const p of node.prereqs) {
      const idx = seen.get(p);
      if (idx === undefined) throw new Error(`${node.code}의 선수 단원 ${p}가 없거나 뒤에 정의됨`);
    }
    seen.set(node.code, i);
  });
}

async function main() {
  validate();

  // 재시드 시 @@unique([domain, orderIndex]) 충돌을 피하기 위해 기존 순서를 임시 음수로 비운다.
  const existing = await prisma.curriculumNode.findMany({ select: { id: true } });
  await prisma.$transaction(
    existing.map((n, i) =>
      prisma.curriculumNode.update({ where: { id: n.id }, data: { orderIndex: -1 - i } }),
    ),
  );

  // 1) 단원 upsert (영역별 orderIndex 자동 부여)
  const counters: Record<Domain, number> = { ALGEBRA: 0, GEOMETRY: 0, STATISTICS: 0 };
  const idByCode = new Map<string, string>();

  for (const node of CURRICULUM) {
    const orderIndex = ++counters[node.domain];
    const data = {
      domain: node.domain,
      gradeLevel: node.gradeLevel,
      chapterName: node.chapterName,
      unitName: node.unitName,
      orderIndex,
      timeMultiplier: node.timeMultiplier,
      rootCauseLabel: node.rootCauseLabel,
    };
    const saved = await prisma.curriculumNode.upsert({
      where: { code: node.code },
      create: { code: node.code, ...data },
      update: data,
    });
    idByCode.set(node.code, saved.id);
  }

  // 2) 선수 단원 연결 (set으로 덮어써서 재실행해도 동일 결과)
  for (const node of CURRICULUM) {
    await prisma.curriculumNode.update({
      where: { code: node.code },
      data: {
        prerequisites: { set: node.prereqs.map((code) => ({ id: idByCode.get(code)! })) },
      },
    });
  }

  // 시드 목록에서 빠진 옛 단원은 학생 기록이 참조할 수 있으므로 삭제하지 않고 경고만 한다.
  const stale = await prisma.curriculumNode.findMany({
    where: { code: { notIn: CURRICULUM.map((n) => n.code) } },
    select: { code: true },
  });
  if (stale.length) {
    console.warn(`⚠ 시드에 없는 기존 단원 ${stale.length}개 (orderIndex 음수로 남음):`, stale.map((s) => s.code));
  }

  console.log(
    `✅ 교육과정 시드 완료: 총 ${CURRICULUM.length}개 소단원 ` +
      `(대수 ${counters.ALGEBRA} / 기하 ${counters.GEOMETRY} / 통계 ${counters.STATISTICS})`,
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
