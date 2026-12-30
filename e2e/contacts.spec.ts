import { expect, test, type Page } from "@playwright/test";
import { db, DESKTOP, device, login, PASSWORD, PEOPLE, PHONE, seedPeople, shot } from "./helpers";

let ids: Awaited<ReturnType<typeof seedPeople>>;
test.beforeAll(async () => {
  ids = await seedPeople();
  const { error } = await db.from("owners").insert([
    { agent_id: ids.dinara, phone: "+77000007701", first_name: "Гульнара", last_name: "Омарова" },
    { agent_id: ids.aigul, phone: "+77000007702", first_name: "Секрет" },
  ]);
  if (error) throw error;
});

const field = (page: Page, name: string) => page.locator(`form [name="${name}"]`);
const pick = async (page: Page, name: string, tel: string[]) => {
  await page.evaluate((contact) => { (window as unknown as { picked: unknown }).picked = contact; }, name || tel.length ? [{ name: [name], tel }] : []);
  await page.getByRole("button", { name: "Из контактов" }).click();
};

test("Android: контакт заполняет хозяина и клиента", async ({ browser }) => {
  const page = await device(browser);
  // Настоящее окно контактов есть только в телефоне, здесь отвечаем за него.
  await page.addInitScript(() => Object.defineProperty(navigator, "contacts", { value: { select: async () => (window as unknown as { picked: unknown }).picked } }));
  await login(page, PEOPLE.dinara.phone, PASSWORD);
  await expect(page.getByText("Здесь пока пусто.")).toBeVisible();
  await page.goto("/crm/objects/new");

  await pick(page, "Марат Сейтов", ["8 (700) 000-45-67", "+7 700 000 45 68"]);
  await expect(field(page, "owner_phone")).toHaveValue("+7 700 000 45 67");
  await expect(field(page, "owner_phone2")).toHaveValue("+7 700 000 45 68");
  await expect(field(page, "owner_first_name")).toHaveValue("Марат");
  await expect(field(page, "owner_last_name")).toHaveValue("Сейтов");
  await shot(page, "contact-object-phone");

  // Закрыли окно, никого не выбрав: ничего не меняется.
  await pick(page, "", []);
  await expect(field(page, "owner_first_name")).toHaveValue("Марат");

  // Хозяин коллеги: предупреждение, от прежнего контакта ничего не осталось.
  await pick(page, "Продавец", ["87000007702"]);
  await expect(page.getByText("Этого хозяина уже ведёт Айгуль Тлеубаева")).toBeVisible();
  await expect(field(page, "owner_first_name")).toHaveValue("Продавец");
  await expect(field(page, "owner_last_name")).toHaveValue("");
  await expect(field(page, "owner_phone2")).toHaveValue("");

  // Свой записанный хозяин: имя из базы, а не из контактов.
  await pick(page, "Гуля Нурсат", ["87000007701"]);
  await expect(page.getByText("Этот хозяин уже есть в вашей базе")).toBeVisible();
  await expect(field(page, "owner_first_name")).toHaveValue("Гульнара");
  await expect(field(page, "owner_last_name")).toHaveValue("Омарова");

  await pick(page, "Джон", ["+1 202 555 0100"]);
  await expect(page.getByText("в контакте не казахстанский номер")).toBeVisible();

  await page.goto("/crm/clients/new");
  await pick(page, "Асель Нурланова", ["87000005566"]);
  await page.getByRole("button", { name: "Сохранить" }).click();
  await expect(page.getByRole("heading", { name: "Асель Нурланова" })).toBeVisible();
});

test("iPhone: подсказка и файл контакта, на компьютере кнопки нет", async ({ browser }) => {
  const context = await browser.newContext({ viewport: PHONE, userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1" });
  const page = await context.newPage();
  await login(page, PEOPLE.aigul.phone, PASSWORD);
  await expect(page.getByText("Здесь пока пусто.")).toBeVisible();
  await page.goto("/crm/owners/new");
  await page.getByRole("button", { name: "Из контактов" }).click();
  await expect(page.getByText("Включите один раз")).toBeVisible();
  await shot(page, "contact-iphone-phone");
  const file = page.locator('input[type="file"]');
  await file.setInputFiles({ name: "a.vcf", mimeType: "text/vcard", buffer: Buffer.from("не контакт") });
  await expect(page.getByText("Это не файл контакта.")).toBeVisible();
  await file.setInputFiles({ name: "Марат.vcf", mimeType: "text/vcard", buffer: Buffer.from("BEGIN:VCARD\r\nVERSION:3.0\r\nN:Сейтов;Марат;;;\r\nFN:Марат Сейтов\r\nTEL;type=CELL:8 700 000 45 67\r\nEND:VCARD\r\n") });
  await expect(field(page, "phone")).toHaveValue("+7 700 000 45 67");
  await expect(page.getByText("Включите один раз")).toBeHidden();
  await page.getByRole("button", { name: "Сохранить" }).click();
  await expect(page.getByRole("heading", { name: "Марат Сейтов" })).toBeVisible();

  await context.addCookies([{ name: "lang", value: "kk", url: "http://localhost:3100" }]);
  await page.goto("/crm/owners/new");
  await page.getByRole("button", { name: "Контактілерден" }).click();
  await shot(page, "contact-iphone-kk");

  const desktop = await device(browser, DESKTOP);
  await login(desktop, PEOPLE.admin.phone, PASSWORD);
  await expect(desktop.getByRole("link", { name: "Добавить" }).first()).toBeVisible();
  await desktop.goto("/crm/objects/new");
  await expect(field(desktop, "owner_phone")).toBeEnabled();
  await expect(desktop.getByRole("button", { name: "Из контактов" })).toHaveCount(0);
});
