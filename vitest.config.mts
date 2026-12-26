import { defineConfig } from "vitest/config";

// Тесты базы идут отдельно: npm run test:db.
export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: { environment: "node", include: ["src/**/*.test.ts"] },
});
