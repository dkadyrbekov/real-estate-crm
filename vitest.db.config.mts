import { defineConfig } from "vitest/config";

// Тесты базы: RLS, constraints, триггеры. Ходят в локальный Supabase (npm run db:start)
// через supabase-js под JWT тестовых пользователей, тем же путём, что и агенты.
export default defineConfig({
  test: {
    environment: "node",
    include: ["supabase/tests/**/*.test.ts"],
    globalSetup: ["./supabase/tests/global-setup.ts"],
    // Тесты одного файла делят базу: идут по очереди.
    fileParallelism: false,
    testTimeout: 20_000,
  },
});
