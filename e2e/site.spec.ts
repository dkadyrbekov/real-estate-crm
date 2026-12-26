import { expect, test, type Page } from "@playwright/test";
import { existsSync, readFileSync } from "node:fs";
import { db, DESKTOP, device, login, PASSWORD, PEOPLE, PHONE, seedPeople, shot } from "./helpers";

const FLATS: Record<string, unknown>[] = [
  { rooms: 2, area: 57, floor: 4, floors: 9, price: 28_500_000, district: "karatau", street: "Тайнаяулица", landmark: "рядом акимат", complex: "Нур Сити", housing_class: "comfort", building: "monolith", features: ["balcony", "parking", "pledged"], year: 2018, renovation: "fresh", furniture: "full", description: "Светлая квартира после ремонта, окна выходят во двор." },
  { rooms: 1, area: 38, floor: 3, floors: 5, price: 19_800_000, district: "alfarabi", landmark: "парк Абая", year: 1984 },
  { rooms: 3, area: 84, floor: 6, floors: 12, price: 41_000_000, district: "enbekshi", landmark: "у парка", features: ["balcony"], year: 2021 },
  { complex: "Оченьдлинноеназвание".repeat(4), rooms: 3, area: 66, floor: 1, floors: 5, price: 33_700_000, district: "abay", landmark: "рядом школа", year: 1979 },
  { rooms: 2, area: 49, floor: 5, floors: 5, price: 24_900_000, district: "turan", landmark: "у рынка", status: "closed" },
  { deal: "rent", rooms: 2, area: 52, floor: 2, floors: 9, price: 180_000, district: "karatau", furniture: "full", deposit: 100_000 },
];
const ids: number[] = [];

test.beforeAll(async () => {
  const people = await seedPeople();
  for (const [i, flat] of FLATS.entries()) {
    const row = { deal: "sale", ...flat, agent_id: people.aigul, created_at: new Date(Date.now() - i * 86_400_000).toISOString() };
    const { data, error } = await db.from("objects").insert(row).select("id").single();
    if (error) throw error;
    ids.push(data.id);
    const owner = await db.from("owners").insert({ agent_id: people.aigul, phone: `+7700000770${i}`, first_name: "Скрытыйхозяин" }).select("id").single();
    await db.from("object_private").insert({ object_id: data.id, house: "15А", flat: "48", owner_id: owner.data!.id, final_price: 17_123_000, note: "тайнаязаметка" });
    // Фото только для снимков экранов.
    if (!process.env.E2E_PHOTOS) continue;
    for (const n of i ? [i + 1] : [1, 4, 2, 7, 5]) {
      const photo = `${process.env.E2E_PHOTOS}/a${n}.jpg`;
      if (!existsSync(photo)) continue;
      const id = crypto.randomUUID();
      for (const name of [id, `${id}_s`]) await db.storage.from("photos").upload(`${data.id}/${name}.jpg`, readFileSync(photo), { contentType: "image/jpeg" });
      await db.from("object_photos").insert({ id, object_id: data.id, width: 1200, height: 900, position: n === 1 ? 0 : n });
    }
  }
});

const prices = (page: Page) => page.locator(".found > .cards .price");

test("сайт: главная, каталог, квартира, ссылка клиенту", async ({ browser }) => {
  const page = await device(browser, DESKTOP);

  await test.step("главная и быстрый поиск", async () => {
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Найдите свой квартал в Шымкенте" })).toBeVisible();
    await expect(page.locator(".card")).toHaveCount(5);
    await expect(page.getByRole("listitem").filter({ hasText: "Каратауский" }).getByRole("link", { name: "Снять: 1" })).toBeVisible();
    await shot(page, "site-home");
    await page.getByLabel("Комнаты").selectOption("3");
    await page.getByLabel("Цена до").fill("35");
    await page.getByRole("button", { name: "Показать квартиры" }).click();
    await expect(page.getByRole("heading", { name: "1 квартира на продажу" })).toBeVisible();
    await expect(prices(page)).toHaveText(["33\u00a0700\u00a0000\u00a0₸"]);
  });

  await test.step("каталог: условия убираются по одному, проданного нет", async () => {
    await page.getByRole("link", { name: "Убрать условие: Цена до" }).click();
    await expect(prices(page)).toHaveCount(2);
    await page.getByRole("link", { name: "Убрать условие: 3 комнаты" }).click();
    await expect(page.getByRole("heading", { name: "4 квартиры на продажу" })).toBeVisible();
    await page.getByText("Балкон").click();
    await page.getByText("Не первый этаж").click();
    await page.getByRole("button", { name: "Показать" }).click();
    await expect(prices(page)).toHaveCount(2);
    await page.getByLabel("Порядок").selectOption("dear");
    await expect(prices(page)).toHaveText(["41\u00a0000\u00a0000\u00a0₸", "28\u00a0500\u00a0000\u00a0₸"]);
    await shot(page, "site-catalog");
    await page.getByLabel("Поиск").fill("акимат");
    await page.getByLabel("Поиск").press("Enter");
    await expect(prices(page)).toHaveText(["28\u00a0500\u00a0000\u00a0₸"]);
    // Условия только для CRM сайт не принимает.
    await page.goto("/flats?status=closed&agent=11111111-1111-1111-1111-111111111111");
    await expect(prices(page)).toHaveCount(4);
  });

  await test.step("ничего не нашлось: что убрать и что ещё посмотреть", async () => {
    await page.goto("/flats?price_max=15&district=karatau");
    await expect(page.getByRole("heading", { name: "Таких квартир пока нет" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Посмотрите другие квартиры" })).toBeVisible();
    await page.setViewportSize(PHONE);
    await shot(page, "site-empty-phone");
    await page.getByRole("link", { name: "Сбросить всё" }).click();
    await expect(prices(page)).toHaveCount(4);
    await page.setViewportSize(DESKTOP);
  });

  await test.step("страница квартиры и возврат к тем же фильтрам", async () => {
    await page.goto("/flats?district=karatau");
    await page.getByRole("link", { name: "28 500 000 ₸" }).click();
    await expect(page.getByRole("heading", { name: "28 500 000 ₸" })).toBeVisible();
    await expect(page.getByText("Каратауский, Нур Сити, рядом акимат. 500 000 ₸ за м²")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Похожие квартиры" })).toBeVisible();
    await expect(page.locator(".callbar").getByRole("link", { name: "WhatsApp" })).toHaveAttribute("href", new RegExp(`wa\\.me/77.*${ids[0]}`));
    await shot(page, "site-flat");
    await page.getByRole("link", { name: "Квартиры на продажу" }).click();
    await expect(page).toHaveURL(/district=karatau/);
    await expect(prices(page)).toHaveCount(1);
  });

  await test.step("закрытого нет и в ответе сервера", async () => {
    for (const path of ["/", "/flats", `/flats/${ids[0]}`, "/flats?q=Тайнаяулица"]) {
      const html = (await (await page.request.get(path)).text()).replaceAll("q=Тайнаяулица", "").replaceAll("«Тайнаяулица»", "");
      for (const secret of ["15А", "Скрытыйхозяин", "7700000770", "17123000", "17 123", "В залоге", "тайнаязаметка", "Айгуль"]) expect(html, `${path}: ${secret}`).not.toContain(secret);
      if (!path.includes("q=")) expect(html, path).not.toContain("Тайнаяулица");
    }
    await page.goto("/flats?q=Тайнаяулица");
    await expect(page.getByRole("heading", { name: "Таких квартир пока нет" })).toBeVisible();
  });

  await test.step("проданной квартиры на сайте нет", async () => {
    for (const id of [ids[4], "999999999999", "abc"]) {
      expect((await page.goto(`/flats/${id}`))!.status()).toBe(404);
      await expect(page.getByRole("heading", { name: "Этой квартиры уже нет на сайте" })).toBeVisible();
    }
  });

  await test.step("телефон и казахский", async () => {
    await page.setViewportSize(PHONE);
    await page.goto("/");
    await shot(page, "site-home-phone");
    await page.goto(`/flats/${ids[3]}`);
    await shot(page, "site-long-phone");
    await page.goto("/flats");
    await shot(page, "site-catalog-phone");
    await page.getByRole("button", { name: "Фильтры" }).click();
    await shot(page, "site-filters-phone");
    await page.getByText("Паркинг").click();
    await page.getByRole("button", { name: "Показать" }).click();
    await expect(prices(page)).toHaveCount(1);
    await page.getByRole("link", { name: "28 500 000 ₸" }).click();
    await expect(page.locator(".callbar")).toBeInViewport();
    await shot(page, "site-flat-phone");
    await page.getByRole("button", { name: "Қазақша" }).click();
    await expect(page.getByRole("heading", { name: "Ұқсас пәтерлер" })).toBeVisible();
    await shot(page, "site-flat-kk");
    await page.goto("/");
    await shot(page, "site-home-kk");
    await page.goto("/flats?price_max=45&rooms=2&deal=sale&not_first=1");
    await page.setViewportSize(DESKTOP);
    await shot(page, "site-catalog-kk");
  });

  await test.step("агент отправляет клиенту ссылку без улицы и телефона хозяина", async () => {
    const agent = await device(browser, DESKTOP);
    await login(agent, PEOPLE.aigul.phone, PASSWORD);
    await expect(agent.getByRole("heading", { name: "Объекты", level: 1 })).toBeVisible();
    await agent.goto(`/crm/objects/${ids[0]}`);
    const href = decodeURIComponent((await agent.getByRole("link", { name: "Отправить клиенту" }).getAttribute("href"))!);
    expect(href).toContain(`/flats/${ids[0]}`);
    expect(href).toContain("Нур Сити");
    expect(href).not.toMatch(/Тайнаяулица|15А|7700000770/);
    await shot(agent, "object-send");
    await agent.goto(`/crm/objects/${ids[4]}`);
    await expect(agent.getByText("Статус: Продан").or(agent.getByLabel("Статус")).first()).toBeVisible();
    await expect(agent.getByRole("link", { name: "Отправить клиенту" })).toHaveCount(0);
    // Из подбора сообщение сразу уходит на номер клиента.
    await agent.goto("/crm/clients/new");
    await agent.getByLabel("Телефон", { exact: true }).fill("+7 700 000 62 11");
    await agent.getByRole("button", { name: "Сохранить и подобрать" }).click();
    await expect(agent.getByRole("link", { name: "Отправить клиенту: 2 комнаты, 57 м²" })).toHaveAttribute("href", /wa\.me\/77000006211\?text=/);
    await shot(agent, "client-send");
  });
});
