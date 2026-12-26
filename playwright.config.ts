import { existsSync } from "node:fs";
import { defineConfig } from "@playwright/test";

// В облачной сессии браузер уже стоит, а версия Playwright может быть другой.
const PREINSTALLED = "/opt/pw-browsers/chromium";

export default defineConfig({
  testDir: "e2e",
  outputDir: "e2e-artifacts/results",
  // Владелец в базе один на всех: сценарии идут по очереди.
  workers: 1,
  timeout: 90_000,
  expect: { timeout: 10_000 },
  reporter: [["list"]],
  use: {
    baseURL: "http://localhost:3100",
    locale: "ru-RU",
    launchOptions: {
      ...(existsSync(PREINSTALLED) ? { executablePath: PREINSTALLED } : {}),
      // Диктовка: микрофон с тестовым звуком, без вопроса о доступе.
      args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"],
    },
  },
  webServer: { command: "npx next start -p 3100", url: "http://localhost:3100", reuseExistingServer: false },
});
