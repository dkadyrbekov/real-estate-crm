import { execFileSync } from "node:child_process";

/**
 * Берёт адрес и ключи локального стека из `supabase status` и кладёт в env для тестов.
 * Прод сюда попасть не может: адрес всегда локальный.
 */
export default function setup() {
  let raw: string;
  try {
    raw = execFileSync("supabase", ["status", "-o", "json"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
  } catch {
    throw new Error("Локальный Supabase не запущен. Запусти: npm run db:start");
  }
  const status = JSON.parse(raw.slice(raw.indexOf("{"))) as Record<string, string>;
  const url = status.API_URL;
  const publishable = status.PUBLISHABLE_KEY ?? status.ANON_KEY;
  const secret = status.SECRET_KEY ?? status.SERVICE_ROLE_KEY;
  if (!url || !publishable || !secret) {
    throw new Error(`supabase status не отдал ключи: ${Object.keys(status).join(", ")}`);
  }
  const host = new URL(url).hostname;
  if (host !== "127.0.0.1" && host !== "localhost") {
    throw new Error(`test:db ходит только в локальный стек, а получил ${url}`);
  }
  process.env.TEST_SUPABASE_URL = url;
  process.env.TEST_SUPABASE_PUBLISHABLE_KEY = publishable;
  process.env.TEST_SUPABASE_SECRET_KEY = secret;
}
