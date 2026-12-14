import { PrismaClient } from "@prisma/client";

// Next.js 개발 모드의 HMR로 인한 PrismaClient 중복 생성을 방지한다.
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma = globalForPrisma.prisma ?? new PrismaClient();

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;
