import { expect, test, type Browser, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
const OWNER = { name: "Руслан Ахметов", phone: "+7 700 000 00 01", password: "vladelec-kvartala" };
const PHONE = { width: 390, height: 844 };
const shots = process.env.E2E_SHOTS;
const shot = async (page: Page, name: string) => {
  // На экране ничего не должно вылезать вбок.
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), name).toBeLessThanOrEqual(0);
  if (shots) await page.screenshot({ path: `${shots}/${name}.png`, fullPage: true });
};
/** Новый контекст: другой браузер без cookies, то есть новое устройство. */
const device = async (browser: Browser, viewport = PHONE) => (await browser.newContext({ viewport })).newPage();

async function login(page: Page, phone: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("Телефон").fill(phone);
  await page.getByLabel("Пароль").fill(password);
  await page.getByRole("button", { name: "Войти" }).click();
}

async function addStaff(page: Page, name: string, phone: string, admin = false) {
  await page.goto("/crm/staff/new");
  await page.getByLabel("Имя и фамилия").fill(name);
  await page.getByLabel("Телефон, он же логин").fill(phone);
  if (admin) await page.getByText("Администратор", { exact: true }).click();
  await page.getByRole("button", { name: "Создать аккаунт" }).click();
  await expect(page.getByText("Аккаунт создан")).toBeVisible();
  return page.locator(".secret").innerText();
}

async function firstPassword(page: Page, password: string) {
  await expect(page.getByRole("heading", { name: "Придумайте свой пароль" })).toBeVisible();
  await page.getByLabel("Новый пароль").fill(password);
  await page.getByLabel("Ещё раз").fill(password);
  await page.getByRole("button", { name: "Сохранить и войти" }).click();
  await expect(page.getByRole("heading", { name: "Сменить пароль" }).or(page.getByRole("heading", { name: "Сотрудники" }))).toBeVisible();
}

test.beforeAll(async () => {
  const { data } = await db.auth.admin.listUsers({ perPage: 1000 });
  for (const user of data.users) await db.auth.admin.deleteUser(user.id);
});

test("от ссылки владельца до лимита устройств и передачи владения", async ({ browser }) => {
  const boss = await device(browser, { width: 1360, height: 860 });

  await test.step("чужая ссылка не создаёт владельца, настоящая создаёт", async () => {
    await boss.goto("/setup#chuzhaya");
    const fill = async () => {
      await boss.getByLabel("Имя и фамилия").fill(OWNER.name);
      await boss.getByLabel("Телефон, он же логин").fill(OWNER.phone);
      await boss.getByLabel("Пароль", { exact: false }).first().fill(OWNER.password);
      await boss.getByLabel("Ещё раз").fill(OWNER.password);
      await boss.getByRole("button", { name: "Создать аккаунт и войти" }).click();
    };
    await fill();
    await expect(boss.getByText("Ссылка не действует или уже использована.")).toBeVisible();
    await shot(boss, "setup");
    await boss.goto("about:blank");
    await boss.goto("/setup#local-owner-setup");
    await fill();
    await expect(boss.getByRole("heading", { name: "Сотрудники" })).toBeVisible();
  });

  const agentTemp = await test.step("владелец заводит агента", async () => {
    const temp = await addStaff(boss, "Динара Омарова", "8 700 000 33 44");
    await expect(boss.getByRole("link", { name: "Отправить в WhatsApp" })).toHaveAttribute("href", /wa\.me\/77000003344\?text=/);
    await shot(boss, "created");
    return temp;
  });

  const laptop = await device(browser);
  await test.step("агент входит, меняет временный пароль, раздела сотрудников не видит", async () => {
    await laptop.goto("/crm/staff");
    await expect(laptop).toHaveURL(/\/login$/);
    await shot(laptop, "login-phone");
    await login(laptop, "+7 700 000 33 44", "nevernyi-parol");
    await expect(laptop.getByText("Телефон или пароль не подходят.")).toBeVisible();
    await expect(laptop.getByLabel("Телефон")).toHaveValue("+7 700 000 33 44");
    await login(laptop, "700 000 33 44", agentTemp);
    await laptop.waitForURL("**/login/password");
    await shot(laptop, "first-password");
    await laptop.goto("/crm/account");
    await expect(laptop).toHaveURL(/\/login\/password$/);
    await laptop.goto("/login/password");
    await laptop.getByLabel("Новый пароль").fill(agentTemp);
    await laptop.getByLabel("Ещё раз").fill(agentTemp);
    await laptop.getByRole("button", { name: "Сохранить и войти" }).click();
    await expect(laptop.getByText("Новый пароль совпадает со старым.")).toBeVisible();
    await firstPassword(laptop, "dinara-parol-1");
    await laptop.goto("/crm/staff");
    await expect(laptop).toHaveURL(/\/crm\/account$/);
    await shot(laptop, "account-phone");
  });

  const second = await device(browser);
  await test.step("второе устройство не входит, пока администратор не добавит место", async () => {
    await login(second, "+7 700 000 33 44", "dinara-parol-1");
    await expect(second.getByRole("heading", { name: "С этого устройства войти нельзя" })).toBeVisible();
    await second.goto("/crm");
    await expect(second).toHaveURL(/\/login$/);
    await second.goto("/login?denied=1");
    await shot(second, "denied-phone");

    await boss.goto("/crm/staff");
    await expect(boss.getByText("Вход не пустили")).toBeVisible();
    await shot(boss, "staff");
    await boss.setViewportSize(PHONE);
    await shot(boss, "staff-phone");
    await boss.getByRole("link", { name: "Динара Омарова" }).click();
    await expect(boss.getByText("Занято 1 из 1")).toBeVisible();
    await shot(boss, "card-phone");
    await boss.setViewportSize({ width: 1360, height: 860 });
    await shot(boss, "card");
    await boss.getByRole("button", { name: "Добавить место" }).click();
    await expect(boss.getByText("Занято 1 из 2")).toBeVisible();
    await login(second, "+7 700 000 33 44", "dinara-parol-1");
    await expect(second.getByRole("heading", { name: "Динара Омарова" })).toBeVisible();
  });

  await test.step("выход место не освобождает, с того же устройства можно войти снова", async () => {
    await laptop.getByRole("button", { name: "Выйти" }).click();
    await expect(laptop.getByRole("heading", { name: "Вход для сотрудников" })).toBeVisible();
    const third = await device(browser);
    await login(third, "+7 700 000 33 44", "dinara-parol-1");
    await expect(third.getByRole("heading", { name: "С этого устройства войти нельзя" })).toBeVisible();
    await login(laptop, "+7 700 000 33 44", "dinara-parol-1");
    await expect(laptop.getByRole("heading", { name: "Динара Омарова" })).toBeVisible();
  });

  await test.step("удалённое устройство сразу теряет доступ", async () => {
    await boss.reload();
    await boss.getByRole("button", { name: "Удалить" }).first().click();
    await shot(boss, "remove");
    await boss.getByRole("button", { name: "Удалить устройство" }).click();
    await expect(boss.getByText("Занято 1 из 2")).toBeVisible();
    await laptop.goto("/crm/account");
    await expect(laptop).toHaveURL(/\/login$/);
    await second.reload();
    await expect(second.getByRole("heading", { name: "Динара Омарова" })).toBeVisible();
  });

  await test.step("новый пароль закрывает все входы и старый пароль", async () => {
    await boss.getByRole("button", { name: "Выдать новый пароль" }).click();
    await boss.getByRole("button", { name: "Выдать пароль" }).click();
    const temp = await boss.locator(".secret").innerText();
    await second.goto("/crm/account");
    await expect(second).toHaveURL(/\/login$/);
    await login(second, "+7 700 000 33 44", "dinara-parol-1");
    await expect(second.getByText("Телефон или пароль не подходят.")).toBeVisible();
    await login(second, "+7 700 000 33 44", temp);
    await firstPassword(second, "dinara-parol-2");
  });

  await test.step("сотрудник сам меняет пароль и остаётся в системе", async () => {
    const change = async (current: string) => {
      await second.getByLabel("Текущий пароль").fill(current);
      await second.getByLabel("Новый пароль").fill("dinara-parol-3");
      await second.getByLabel("Ещё раз").fill("dinara-parol-3");
      await second.getByRole("button", { name: "Сменить пароль" }).click();
    };
    await change("ne-tot-parol");
    await expect(second.getByText("Текущий пароль не подходит.")).toBeVisible();
    await change("dinara-parol-2");
    await expect(second.getByText("Пароль изменён.")).toBeVisible();
    await second.reload();
    await expect(second).toHaveURL(/\/crm\/account$/);
  });

  await test.step("новый телефон становится логином", async () => {
    await boss.reload();
    await boss.getByLabel("Телефон").fill("+7 700 000 33 55");
    await boss.getByRole("button", { name: "Сохранить" }).click();
    await expect(boss.getByText("Сохранено.")).toBeVisible();
    await second.getByRole("button", { name: "Выйти" }).click();
    await login(second, "+7 700 000 33 55", "dinara-parol-3");
    await expect(second.getByRole("heading", { name: "Динара Омарова" })).toBeVisible();
  });

  await test.step("передача владения", async () => {
    const temp = await addStaff(boss, "Айгуль Тлеубаева", "+7 700 000 11 22", true);
    await boss.getByRole("link", { name: "Открыть карточку сотрудника" }).click();
    await expect(boss.getByText(/Передать владение можно после того/)).toBeVisible();
    const next = await device(browser);
    await login(next, "+7 700 000 11 22", temp);
    await firstPassword(next, "aigul-parol-1");
    await boss.reload();
    await boss.getByRole("button", { name: "Передать владение" }).click();
    await shot(boss, "transfer");
    await boss.getByRole("button", { name: "Передать владение" }).click();
    await expect(boss.getByRole("button", { name: "Передать владение" })).toBeHidden();
    await next.goto("/crm/staff");
    await next.getByRole("link", { name: OWNER.name }).click();
    await next.getByRole("button", { name: "Снять права администратора" }).click();
    await next.getByRole("button", { name: "Снять права администратора" }).click();
    await expect(next.getByRole("button", { name: "Сделать администратором" })).toBeVisible();
    await boss.goto("/crm/staff");
    await expect(boss).toHaveURL(/\/crm\/account$/);
  });

  await test.step("казахский", async () => {
    await second.getByRole("button", { name: "Қазақша" }).click();
    await expect(second.getByRole("heading", { name: "Құпиясөзді өзгерту" })).toBeVisible();
    await shot(second, "account-kk");
    await second.getByRole("button", { name: "Шығу" }).click();
    await expect(second.locator("html")).toHaveAttribute("lang", "kk");
    await expect(second.getByRole("heading", { name: "Қызметкерлерге кіру" })).toBeVisible();
    await shot(second, "login-kk");
  });
});
