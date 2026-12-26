import "server-only";
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";

function env(name: string, value: string | undefined): string {
  if (!value) throw new Error(`Нет переменной ${name}`);
  return value;
}
const url = () => env("NEXT_PUBLIC_SUPABASE_URL", process.env.NEXT_PUBLIC_SUPABASE_URL);
const publishable = () => env("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
const stateless = { auth: { persistSession: false, autoRefreshToken: false } };

/** Под сессией сотрудника из cookies: доступ решает база. */
export async function supabaseUser() {
  const store = await cookies();
  return createServerClient(url(), publishable(), {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (all) => {
        try {
          for (const { name, value, options } of all) store.set(name, value, options);
        } catch {
          // Серверный компонент не пишет cookies: сессию продлевает proxy.
        }
      },
    },
  });
}

/** Без сессии и cookies: проверить пароль до того, как пустить браузер. */
export const supabaseGuest = () => createClient(url(), publishable(), stateless);

/** Секретный ключ обходит RLS: только вход, аккаунты в Auth и функции, закрытые для сотрудников. */
export const supabaseServer = () => createClient(url(), env("SUPABASE_SECRET_KEY", process.env.SUPABASE_SECRET_KEY), stateless);
