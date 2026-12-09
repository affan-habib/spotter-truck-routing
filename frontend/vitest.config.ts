import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Unit tests sit beside the code; e2e/ holds Playwright tests, run with `npm run test:e2e`.
    include: ["src/**/*.test.ts"],
  },
});
