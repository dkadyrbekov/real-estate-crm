import { expect, test, type Page } from "@playwright/test";
import { existsSync, readFileSync } from "node:fs";
import { db, device, login, PASSWORD, PEOPLE, PHONE, seedPeople, shot } from "./helpers";

const WIDE = { width: 1440, height: 900 };
type Seed = Record<string, unknown> & { agent: "dinara" | "aigul"; house?: string; flat?: string; owner?: string };
const FLATS: Seed[] = [
  { agent: "dinara", rooms: 2, area: 57, floor: 4, floors: 9, price: 28_500_000, district: "karatau", street: "мкр Нурсат", landmark: "Рядом акимат", housing_class: "comfort", features: ["balcony"], year: 2018, house: "15А", flat: "48", owner: "+77000004567" },
  { agent: "aigul", rooms: 1, area: 38, floor: 3, floors: 5, price: 19_800_000, district: "alfarabi", landmark: "Парк Абая", housing_class: "s105", renovation: "fresh", year: 1984, house: "7", flat: "12", owner: "+77000007788" },
  { agent: "aigul", rooms: 3, area: 84, floor: 6, floors: 12, price: 41_000_000, district: "enbekshi", complex: "Нур Сити", housing_class: "business", features: ["balcony", "parking"], year: 2021 },
  { agent: "dinara", rooms: 3, area: 66, floor: 1, floors: 5, price: 33_700_000, district: "abay", landmark: "Рядом школа", housing_class: "s77", year: 1979 },
  { agent: "aigul", rooms: 5, area: 120, floor: 5, floors: 5, price: 62_000_000, district: "turan", landmark: "У рынка", status: "closed" },
  { agent: "dinara", rooms: 2, area: 49, floor: 5, floors: 5, price: 24_900_000, district: "turan", landmark: "У рынка", status: "archived" },
  { agent: "aigul", deal: "rent", rooms: 2, area: 52, floor: 2, floors: 9, price: 180_000, district: "karatau", furniture: "full" },
];

test.beforeAll(async () => {
  const ids = await seedPeople();
  for (const [i, { agent, house, flat, owner, ...rest }] of FLATS.entries()) {
    const row = { deal: "sale", ...rest, agent_id: ids[agent], created_at: new Date(Date.now() - i * 86_400_000 * 5).toISOString() };
    const { data, error } = await db.from("objects").insert(row).select("id").single();
    if (error) throw error;
    const known = owner && (await db.from("owners").insert({ agent_id: ids[agent], phone: owner, first_name: "Марат" }).select("id").single()).data!.id;
    await db.from("object_private").insert({ object_id: data.id, house, flat, owner_id: known || null });
    // Фото только для снимков экранов.
    const photo = `${process.env.E2E_PHOTOS}/a${(i % 7) + 1}.jpg`;
    if (!process.env.E2E_PHOTOS || !existsSync(photo)) continue;
    const id = crypto.randomUUID();
    for (const name of [id, `${id}_s`]) await db.storage.from("photos").upload(`${data.id}/${name}.jpg`, readFileSync(photo), { contentType: "image/jpeg" });
    await db.from("object_photos").insert({ id, object_id: data.id, width: 1200, height: 900 });
  }
});

const rows = (page: Page) => page.locator("table.t tbody tr");
const prices = (page: Page) => page.locator("table.t tbody tr td:nth-child(3)");
const search = async (page: Page, text: string) => {
  await page.getByLabel("Поиск").fill(text);
  await page.getByLabel("Поиск").press("Enter");
  await page.waitForURL((url) => (url.searchParams.get("q") ?? "") === text);
};

test("каталог: поиск, фильтры, порядок, просмотр рядом", async ({ browser }) => {
  const page = await device(browser, WIDE);
  await login(page, PEOPLE.dinara.phone, PASSWORD);

  await test.step("архив скрыт, проданное видно, вкладки считают", async () => {
    await expect(rows(page)).toHaveCount(5);
    await expect(page.getByRole("link", { name: "Все, 5" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Мои, 2" })).toBeVisible();
    await shot(page, "catalog");
    await page.getByRole("link", { name: "Аренда" }).click();
    await expect(rows(page)).toHaveCount(1);
    await page.getByRole("link", { name: "Продажа" }).click();
    await expect(rows(page)).toHaveCount(5);
  });

  await test.step("просмотр рядом: у своего контакты открыты, у чужого закрыты", async () => {
    const preview = page.locator(".preview");
    await expect(preview.getByText("+7 700 000 45 67")).toBeVisible();
    await page.getByRole("link", { name: "1 комната, 38 м²" }).click();
    await expect(preview.getByText("Хозяин и телефон")).toBeVisible();
    await expect(preview.getByText("Объект ведёт Айгуль Тлеубаева")).toBeVisible();
    await shot(page, "catalog-other");
    await preview.getByRole("link", { name: "Открыть карточку" }).click();
    await expect(page.getByRole("heading", { name: /^Объект \d+$/ })).toBeVisible();
    await page.goBack();
  });

  await test.step("поиск: свой телефон и квартира находятся, чужие нет", async () => {
    await search(page, "8 700 000 45 67");
    await expect(rows(page)).toHaveCount(1);
    await search(page, "нурсат 48");
    await expect(rows(page)).toHaveCount(1);
    await search(page, "+7 700 000 77 88");
    await expect(page.getByText("Ничего не нашлось.")).toBeVisible();
    await search(page, "нур сити");
    await expect(prices(page)).toHaveText(["41\u00a0000\u00a0000\u00a0₸"]);
    await search(page, "");
    await expect(rows(page)).toHaveCount(5);
  });

  await test.step("фильтры складываются, остаются в адресе и сбрасываются", async () => {
    await page.getByRole("button", { name: "Фильтры" }).click();
    await page.getByText("3", { exact: true }).click();
    await page.getByText("4 и больше").click();
    await page.getByText("Не последний", { exact: true }).click();
    await page.getByLabel("Площадь от").fill("60");
    await shot(page, "filters");
    await page.getByRole("button", { name: "Показать" }).click();
    await expect(prices(page)).toHaveText(["41\u00a0000\u00a0000\u00a0₸", "33\u00a0700\u00a0000\u00a0₸"]);
    await expect(page.getByRole("button", { name: "Фильтры, 3" })).toBeVisible();
    await page.getByRole("button", { name: "Фильтры, 3" }).click();
    await page.getByText("Не первый этаж").click();
    await page.getByLabel("Цена до").fill("45 000 000");
    await page.getByText("Паркинг").click();
    await page.getByRole("button", { name: "Показать" }).click();
    await expect(rows(page)).toHaveCount(1);
    await page.reload();
    await expect(rows(page)).toHaveCount(1);
    await expect(page.getByRole("link", { name: "Мои, 0" })).toBeVisible();
    await page.getByRole("button", { name: "Фильтры, 6" }).click();
    await page.getByRole("link", { name: "Сбросить" }).click();
    await expect(rows(page)).toHaveCount(5);
  });

  await test.step("непринятый ввод и сброс без «Показать»", async () => {
    const [filters, show] = [page.getByRole("button", { name: "Фильтры" }), page.getByRole("button", { name: "Показать" })];
    await filters.click();
    await page.getByLabel("Цена до").fill("abc");
    await show.click();
    await expect(show).toBeHidden();
    await filters.click();
    await expect(page.getByLabel("Цена до")).toHaveValue("");
    await page.getByText("Балкон").click();
    await page.getByRole("link", { name: "Сбросить" }).click();
    await filters.click();
    await expect(page.getByLabel("Балкон")).not.toBeChecked();
    await page.getByLabel("Цена до").fill("28,5");
    await page.getByLabel("Год постройки до").fill("28500000");
    await show.click();
    await expect(prices(page)).toHaveText(["28\u00a0500\u00a0000\u00a0₸", "19\u00a0800\u00a0000\u00a0₸"]);
  });

  await test.step("статус, агент и дата", async () => {
    await page.goto("/crm/objects?status=archived");
    await expect(prices(page)).toHaveText(["24\u00a0900\u00a0000\u00a0₸"]);
    await page.getByRole("button", { name: "Фильтры" }).click();
    await page.getByLabel("Статус").selectOption("");
    await page.getByLabel("Агент").selectOption({ label: "Айгуль Тлеубаева" });
    await page.getByLabel("Дата добавления").selectOption("week");
    await page.getByRole("button", { name: "Показать" }).click();
    await expect(prices(page)).toHaveText(["19\u00a0800\u00a0000\u00a0₸"]);
  });

  await test.step("порядок", async () => {
    await page.goto("/crm/objects?scope=mine");
    await page.getByLabel("Порядок").selectOption("dear");
    await expect(page).toHaveURL(/sort=dear/);
    await expect(page).toHaveURL(/scope=mine/);
    await expect(prices(page)).toHaveText(["33\u00a0700\u00a0000\u00a0₸", "28\u00a0500\u00a0000\u00a0₸"]);
  });

  await test.step("чужое не приходит и в ответе сервера", async () => {
    const html = await (await page.request.get("/crm/objects")).text();
    expect(html).toContain("000 45 67");
    expect(html).not.toContain("77000007788");
    expect(html).not.toContain("000 77 88");
  });

  await test.step("телефон и казахский", async () => {
    await page.setViewportSize(PHONE);
    await page.goto("/crm/objects?district=karatau&district=abay");
    await expect(rows(page)).toHaveCount(2);
    await shot(page, "catalog-phone");
    await page.getByRole("button", { name: "Фильтры, 1" }).click();
    await shot(page, "filters-phone");
    // Кнопка прилипает к низу экрана и не прячется под меню.
    await page.evaluate(() => scrollTo(0, 0));
    const [button, menu] = [await page.getByRole("button", { name: "Показать" }).boundingBox(), await page.locator("nav.tabs").boundingBox()];
    expect(button!.y + button!.height).toBeLessThanOrEqual(menu!.y);
    await page.getByRole("button", { name: "Показать" }).click();
    await page.getByRole("link", { name: "2 комнаты, 57 м²" }).click();
    await expect(page.getByRole("heading", { name: /^Объект \d+$/ })).toBeVisible();
    await page.getByRole("link", { name: "Назад" }).click();
    await expect(page.getByRole("button", { name: "Фильтры, 1" })).toBeVisible();
    await page.goto("/crm/objects?status=closed");
    await page.getByRole("link", { name: "5 комнат, 120 м²" }).click();
    await expect(page.getByText("Статус: Продан").first()).toBeVisible();
    await page.goto("/crm/account");
    await page.getByRole("button", { name: "Қазақша" }).click();
    await expect(page.getByRole("heading", { name: "Құпиясөзді өзгерту" })).toBeVisible();
    await page.goto("/crm/objects");
    await page.getByRole("button", { name: "Сүзгілер" }).click();
    await shot(page, "filters-kk-phone");
    await page.setViewportSize(WIDE);
    await shot(page, "filters-kk");
  });
});
