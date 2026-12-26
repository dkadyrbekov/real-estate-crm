import { expect, type Browser, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { authEmail } from "../src/lib/phone";

export const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
export const PHONE = { width: 390, height: 844 };
export const DESKTOP = { width: 1360, height: 860 };

const shots = process.env.E2E_SHOTS;
export const shot = async (page: Page, name: string) => {
  // На экране ничего не должно вылезать вбок.
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), name).toBeLessThanOrEqual(0);
  if (shots) await page.screenshot({ path: `${shots}/${name}.png`, fullPage: true });
};

/** Новый контекст: другой браузер без cookies, то есть новое устройство. */
export const device = async (browser: Browser, viewport = PHONE) => (await browser.newContext({ viewport })).newPage();

export async function login(page: Page, phone: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("Телефон").fill(phone);
  await page.getByLabel("Пароль").fill(password);
  await page.getByRole("button", { name: "Войти" }).click();
}

export async function clearDatabase() {
  // Объекты и хозяева держат сотрудников, поэтому сначала они.
  for (const table of ["objects", "owners", "clients"]) {
    const { error } = await db.from(table).delete().gt("id", 0);
    if (error) throw error;
  }
  const { data } = await db.auth.admin.listUsers({ perPage: 1000 });
  for (const user of data.users) await db.auth.admin.deleteUser(user.id);
}

export const PASSWORD = "parol-dlya-testa";
export const PEOPLE = {
  admin: { name: "Руслан Ахметов", phone: "+77000000001", role: "owner" },
  dinara: { name: "Динара Омарова", phone: "+77000003344", role: "agent" },
  aigul: { name: "Айгуль Тлеубаева", phone: "+77000001122", role: "agent" },
} as const;

/** Пустая база с владельцем и двумя агентами, минуя сайт. */
export async function seedPeople() {
  await clearDatabase();
  const ids = {} as Record<keyof typeof PEOPLE, string>;
  for (const [key, { name, phone, role }] of Object.entries(PEOPLE)) {
    const { data, error } = await db.auth.admin.createUser({ email: authEmail(phone), password: PASSWORD, email_confirm: true });
    if (error) throw error;
    await db.from("profiles").insert({ id: data.user.id, full_name: name, phone, role });
    await db.from("staff_access").insert({ user_id: data.user.id, must_change_password: false });
    ids[key as keyof typeof PEOPLE] = data.user.id;
  }
  return ids;
}
