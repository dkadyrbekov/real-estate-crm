import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { createHash, randomInt, randomUUID } from "node:crypto";

function env(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} не задан: тесты запускаются через npm run test:db`);
  return value;
}

const noSession = { auth: { persistSession: false, autoRefreshToken: false } };

/** Секретный ключ: подготовка, уборка и то, что на сайте делает сервер. */
export const server = () => createClient(env("TEST_SUPABASE_URL"), env("TEST_SUPABASE_SECRET_KEY"), noSession);

/** Publishable key без входа. */
export const guest = () => createClient(env("TEST_SUPABASE_URL"), env("TEST_SUPABASE_PUBLISHABLE_KEY"), noSession);

export const hash = (value: string) => createHash("sha256").update(value).digest("hex");
export const randomPhone = () => `+7700${randomInt(1_000_000, 9_999_999)}`;

export type Person = { id: string; email: string; password: string; phone: string };

const created: string[] = [];

export async function authUser(): Promise<Person> {
  const email = `test-${randomUUID()}@kvartal.test`;
  const password = randomUUID();
  const { data, error } = await server().auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  created.push(data.user.id);
  return { id: data.user.id, email, password, phone: randomPhone() };
}

export async function cleanUp() {
  // Объекты держат сотрудника: удаляются первыми.
  if (created.length) {
    const own = await server().from("objects").delete().in("agent_id", created);
    if (own.error) throw own.error;
    await server().from("owners").delete().in("agent_id", created);
    await server().from("clients").delete().in("agent_id", created);
  }
  for (const id of created.splice(0)) await server().auth.admin.deleteUser(id);
}

/** Сотрудник сразу в базе, минуя сайт. */
export async function staff(role: "owner" | "admin" | "agent", access: { slots?: number; temporary?: boolean } = {}) {
  const person = await authUser();
  const db = server();
  const profile = await db.from("profiles").insert({ id: person.id, full_name: `Тест ${role}`, phone: person.phone, role });
  if (profile.error) throw profile.error;
  const row = { user_id: person.id, device_slots: access.slots ?? 1, must_change_password: access.temporary ?? false };
  const inserted = await db.from("staff_access").insert(row);
  if (inserted.error) throw inserted.error;
  return person;
}

/** Вход паролем прямо в Auth, как мог бы сделать агент в обход сайта. */
export async function signIn(person: Person): Promise<{ client: SupabaseClient; session: string }> {
  const client = guest();
  const { data, error } = await client.auth.signInWithPassword({ email: person.email, password: person.password });
  if (error) throw error;
  const payload = JSON.parse(Buffer.from(data.session.access_token.split(".")[1]!, "base64url").toString());
  return { client, session: payload.session_id };
}

/** Вход через сайт с конкретного браузера. */
export async function enter(person: Person, device: string) {
  const { client, session } = await signIn(person);
  const { data, error } = await server().rpc("register_device", {
    p_user: person.id, p_session: session, p_token_hash: hash(device), p_label: device,
  });
  if (error) throw error;
  return { client, session, result: data as string };
}
