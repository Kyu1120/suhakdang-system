#!/usr/bin/env node
// 수학당 DB 읽기 전용 MCP 서버 (외부 패키지 없음: Node 내장 node:sqlite 사용)
//
// - DB 파일을 readOnly 모드로 열기 때문에 INSERT/UPDATE/DELETE/DROP 등은 SQLite가 거부한다.
// - 추가로 SELECT / WITH / PRAGMA 로 시작하지 않는 쿼리는 실행 전에 막는다.
// - 한 번에 돌려주는 행 수를 제한해 학생 데이터가 대량으로 대화에 들어가지 않게 한다.

import { DatabaseSync } from "node:sqlite";
import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createInterface } from "node:readline";

const PROJECT_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const DB_PATH = process.env.SUHAKDANG_DB_PATH ?? resolve(PROJECT_DIR, "prisma/dev.db");
const MAX_ROWS = 200;

let db = null;
function getDb() {
  if (db) return db;
  if (!existsSync(DB_PATH)) {
    throw new Error(`DB 파일이 없습니다: ${DB_PATH} (npm run db:migrate 후 다시 시도)`);
  }
  db = new DatabaseSync(DB_PATH, { readOnly: true });
  return db;
}

// SQLite가 돌려주는 BigInt 등을 JSON으로 바꿀 수 있게 정리
const toJson = (v) => JSON.stringify(v, (_, x) => (typeof x === "bigint" ? Number(x) : x), 2);

function runQuery(sql) {
  const trimmed = sql.trim().replace(/;+\s*$/, "");
  if (!/^(select|with|pragma)\b/i.test(trimmed)) {
    throw new Error("읽기 전용 서버입니다. SELECT / WITH / PRAGMA 쿼리만 실행할 수 있습니다.");
  }
  if (trimmed.includes(";")) {
    throw new Error("한 번에 하나의 쿼리만 실행할 수 있습니다.");
  }
  const rows = getDb().prepare(trimmed).all();
  const truncated = rows.length > MAX_ROWS;
  return { rowCount: rows.length, truncated, rows: rows.slice(0, MAX_ROWS) };
}

const TOOLS = [
  {
    name: "list_tables",
    description: "수학당 DB(SQLite)의 테이블 목록과 각 테이블의 행 수를 보여준다.",
    inputSchema: { type: "object", properties: {} },
    run: () => {
      const names = getDb()
        .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
        .all()
        .map((r) => r.name);
      return names.map((name) => ({
        table: name,
        rows: Number(getDb().prepare(`SELECT COUNT(*) AS n FROM "${name.replace(/"/g, '""')}"`).get().n),
      }));
    },
  },
  {
    name: "describe_table",
    description: "테이블의 컬럼 이름, 타입, 기본값, 인덱스를 보여준다.",
    inputSchema: {
      type: "object",
      properties: { table: { type: "string", description: "테이블 이름 (예: Student)" } },
      required: ["table"],
    },
    run: ({ table }) => {
      const exists = getDb()
        .prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name = ?")
        .get(table);
      if (!exists) throw new Error(`테이블이 없습니다: ${table}`);
      const q = `"${String(table).replace(/"/g, '""')}"`;
      return {
        columns: getDb().prepare(`PRAGMA table_info(${q})`).all(),
        indexes: getDb().prepare(`PRAGMA index_list(${q})`).all(),
      };
    },
  },
  {
    name: "query",
    description: `읽기 전용 SQL(SELECT / WITH / PRAGMA)을 실행한다. 결과는 최대 ${MAX_ROWS}행까지만 돌려준다. 학생 개인정보가 필요 이상으로 노출되지 않도록 필요한 컬럼만 고르고 집계(COUNT, AVG 등)를 우선 사용한다.`,
    inputSchema: {
      type: "object",
      properties: { sql: { type: "string", description: "실행할 SQL 한 문장" } },
      required: ["sql"],
    },
    run: ({ sql }) => runQuery(sql),
  },
];

// ── MCP stdio (JSON-RPC 2.0, 줄 단위) ──────────────────────────
const send = (msg) => process.stdout.write(JSON.stringify({ jsonrpc: "2.0", ...msg }) + "\n");

function handle(msg) {
  const { id, method, params } = msg;
  if (id === undefined) return; // 알림(notifications/*)은 응답하지 않는다

  switch (method) {
    case "initialize":
      return send({
        id,
        result: {
          protocolVersion: params?.protocolVersion ?? "2025-06-18",
          capabilities: { tools: {} },
          serverInfo: { name: "suhakdang-db", version: "0.1.0" },
          instructions:
            "수학당 학원 DB를 읽기 전용으로 조회한다. 쓰기는 불가능하다. 학생 개인정보는 필요한 만큼만 조회한다.",
        },
      });
    case "ping":
      return send({ id, result: {} });
    case "tools/list":
      return send({
        id,
        result: { tools: TOOLS.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })) },
      });
    case "tools/call": {
      const tool = TOOLS.find((t) => t.name === params?.name);
      if (!tool) return send({ id, error: { code: -32602, message: `알 수 없는 도구: ${params?.name}` } });
      try {
        const result = tool.run(params?.arguments ?? {});
        return send({ id, result: { content: [{ type: "text", text: toJson(result) }] } });
      } catch (e) {
        return send({ id, result: { isError: true, content: [{ type: "text", text: String(e.message ?? e) }] } });
      }
    }
    default:
      return send({ id, error: { code: -32601, message: `지원하지 않는 메서드: ${method}` } });
  }
}

createInterface({ input: process.stdin }).on("line", (line) => {
  if (!line.trim()) return;
  try {
    handle(JSON.parse(line));
  } catch {
    send({ id: null, error: { code: -32700, message: "JSON 파싱 오류" } });
  }
});
