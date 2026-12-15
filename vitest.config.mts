import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["src/**/*.test.ts"],
  },
  resolve: {
    // 경로에 한글 폴더가 있어 URL.pathname(퍼센트 인코딩) 대신 fileURLToPath를 쓴다.
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
});
