// e2e против локального Supabase: собирает сайт с его адресом и ключами и запускает Playwright. В прод не ходит.
import { execFileSync, spawnSync } from "node:child_process";

const raw = execFileSync("supabase", ["status", "-o", "json"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
const status = JSON.parse(raw.slice(raw.indexOf("{")));
if (!["127.0.0.1", "localhost"].includes(new URL(status.API_URL).hostname)) throw new Error("e2e ходит только в локальную базу");
// Ссылка владельца одноразовая: возвращаем её перед каждым прогоном.
execFileSync("psql", [status.DB_URL, "-q", "-f", "supabase/seed.sql"], { stdio: "inherit" });
const env = {
  ...process.env,
  NEXT_PUBLIC_SUPABASE_URL: status.API_URL,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: status.PUBLISHABLE_KEY,
  SUPABASE_SECRET_KEY: status.SECRET_KEY,
  // Вместо OpenAI отвечает сам сценарий: e2e/dictation.spec.ts.
  OPENAI_API_KEY: "e2e",
  OPENAI_BASE_URL: "http://127.0.0.1:3199",
};
if (!process.env.E2E_SKIP_BUILD) {
  const build = spawnSync("npx", ["next", "build"], { stdio: "inherit", env });
  if (build.status !== 0) process.exit(build.status ?? 1);
}
const run = spawnSync("npx", ["playwright", "test", ...process.argv.slice(2)], { stdio: "inherit", env });
process.exit(run.status ?? 1);
