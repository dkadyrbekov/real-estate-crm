import { expect, type Browser, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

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
  for (const table of ["objects", "owners"]) {
    const { error } = await db.from(table).delete().gt("id", 0);
    if (error) throw error;
  }
  const { data } = await db.auth.admin.listUsers({ perPage: 1000 });
  for (const user of data.users) await db.auth.admin.deleteUser(user.id);
}
