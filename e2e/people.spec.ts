import { expect, test, type Page } from "@playwright/test";
import { existsSync, readFileSync } from "node:fs";
import { db, DESKTOP, device, login, PASSWORD, PEOPLE, PHONE, seedPeople, shot } from "./helpers";

let ids: Awaited<ReturnType<typeof seedPeople>>;

/** Чужие квартиры, часть под запрос клиента. */
test.beforeAll(async () => {
  ids = await seedPeople();
  const flats = [
    { rooms: 3, area: 66, floor: 3, floors: 5, price: 33_700_000, district: "abay", landmark: "Рядом школа" },
    { rooms: 2, price: 24_900_000, district: "karatau", landmark: "У рынка" },
    { rooms: 2, area: 50, floor: 1, floors: 5, price: 20_000_000, district: "karatau" },
    { rooms: 2, area: 60, floor: 3, floors: 5, price: 36_000_000, district: "karatau" },
  ];
  for (const [i, flat] of flats.entries()) {
    const { data, error } = await db.from("objects").insert({ deal: "sale", agent_id: ids.aigul, ...flat }).select("id").single();
    if (error) throw error;
    const owner = await db.from("owners").insert({ agent_id: ids.aigul, phone: `+7700000778${i}`, first_name: "Гульнара" }).select("id").single();
    await db.from("object_private").insert({ object_id: data.id, owner_id: owner.data!.id });
    const photo = `${process.env.E2E_PHOTOS}/a${i + 2}.jpg`;
    if (!process.env.E2E_PHOTOS || !existsSync(photo)) continue;
    const id = crypto.randomUUID();
    for (const name of [id, `${id}_s`]) await db.storage.from("photos").upload(`${data.id}/${name}.jpg`, readFileSync(photo), { contentType: "image/jpeg" });
    await db.from("object_photos").insert({ id, object_id: data.id, width: 1200, height: 900 });
  }
});

const rows = (page: Page) => page.locator("table.t tbody tr");
const search = async (page: Page, text: string) => {
  await page.getByLabel("Поиск").fill(text);
  await page.getByLabel("Поиск").press("Enter");
  await page.waitForURL((url) => url.searchParams.get("q") === text);
};

test("хозяева и клиенты: запись, дубли, подбор, совпадения", async ({ browser }) => {
  const dinara = await device(browser, PHONE);
  await login(dinara, PEOPLE.dinara.phone, PASSWORD);

  await test.step("новый хозяин: телефон коллеги предупреждает, но сохранить можно", async () => {
    await dinara.getByRole("link", { name: "Хозяева" }).click();
    await expect(dinara.getByText("Хозяев пока нет.")).toBeVisible();
    await dinara.getByRole("link", { name: "Добавить" }).click();
    await dinara.getByLabel("Имя").fill("Марат");
    await dinara.getByLabel("Фамилия").fill("Сейтов");
    await dinara.getByLabel("Телефон", { exact: true }).fill("8 700 000 77 80");
    await dinara.getByLabel("Второй телефон").fill("123");
    await expect(dinara.getByText("Этого хозяина уже ведёт Айгуль Тлеубаева")).toBeVisible();
    await expect(dinara.getByText("Гульнара")).toHaveCount(0);
    await shot(dinara, "owner-new-phone");
    await dinara.getByRole("button", { name: "Сохранить" }).click();
    await expect(dinara.getByText("Проверьте второй телефон")).toBeVisible();
    await expect(dinara.getByLabel("Имя")).toHaveValue("Марат");
    await dinara.getByLabel("Второй телефон").fill("+7 700 000 45 68");
    await dinara.getByLabel("Заметка").fill("Звонить после 18:00. Торгуется.");
    await dinara.getByRole("button", { name: "Сохранить" }).click();
    await expect(dinara.getByRole("heading", { name: "Марат Сейтов" })).toBeVisible();
    await expect(dinara.getByText("Телефон записан и у другого агента.")).toBeVisible();
    await expect(dinara.getByText("Объектов нет")).toBeVisible();
  });

  await test.step("второй раз тот же телефон не записать", async () => {
    await dinara.goto("/crm/owners/new");
    await dinara.getByLabel("Телефон", { exact: true }).fill("+7 700 000 77 80");
    await dinara.getByRole("button", { name: "Сохранить" }).click();
    await expect(dinara.getByText("Хозяин с таким телефоном у вас уже есть.")).toBeVisible();
  });

  await test.step("квартира из карточки хозяина", async () => {
    await dinara.goto("/crm/owners");
    await dinara.getByRole("link", { name: "Марат Сейтов" }).click();
    await dinara.getByRole("link", { name: "Добавить квартиру" }).click();
    await expect(dinara.getByLabel("Телефон хозяина")).toHaveValue("+7 700 000 77 80");
    await expect(dinara.getByLabel("Имя")).toHaveValue("Марат");
    await expect(dinara.getByLabel("Имя")).not.toBeEditable();
    await expect(dinara.getByText("Этот хозяин уже есть в вашей базе")).toBeVisible();
    // Другой номер: данные прежнего хозяина не достаются новому.
    const phone = dinara.getByLabel("Телефон хозяина");
    await phone.fill("+7 700 000 99 99");
    await phone.blur();
    await expect(dinara.getByLabel("Имя")).toHaveValue("");
    await phone.fill("+7 700 000 77 80");
    await phone.blur();
    await expect(dinara.getByLabel("Имя")).toHaveValue("Марат");
    await dinara.locator("form [name=district]").selectOption("karatau");
    await dinara.locator("form [name=rooms]").fill("2");
    await dinara.locator("form [name=area]").fill("57");
    await dinara.getByLabel("Рекламная цена, ₸").fill("28500000");
    await dinara.getByRole("button", { name: "Сохранить объект" }).click();
    await expect(dinara.getByRole("heading", { name: /^Объект \d+$/ })).toBeVisible();
    await dinara.getByRole("link", { name: "Марат Сейтов" }).click();
    await expect(rows(dinara)).toHaveCount(1);
    await expect(dinara.getByText("Продажа, активен")).toBeVisible();
    await shot(dinara, "owner-card-phone");
    await dinara.goto("/crm/owners");
    await expect(dinara.getByText("1 на продажу")).toBeVisible();
    await expect(rows(dinara)).toHaveCount(1);
    await shot(dinara, "owners-phone");
    await search(dinara, "77 80");
    await expect(rows(dinara)).toHaveCount(1);
    await search(dinara, "гульнара");
    await expect(dinara.getByText("Никого не нашли.")).toBeVisible();
  });

  await test.step("правка хозяина отменяет старый черновик объекта", async () => {
    await dinara.goto("/crm/objects");
    await dinara.getByRole("link", { name: "2 комнаты, 57 м²" }).click();
    await dinara.getByRole("link", { name: "Изменить" }).click();
    await dinara.waitForURL(/edit$/);
    const edit = dinara.url();
    await dinara.locator("form [name=floor]").fill("4");
    await dinara.goto("/crm/owners");
    await dinara.getByRole("link", { name: "Марат Сейтов" }).click();
    await dinara.getByRole("link", { name: "Изменить" }).click();
    await dinara.getByLabel("Имя").fill("Мурат");
    await dinara.getByRole("button", { name: "Сохранить" }).click();
    await expect(dinara.getByRole("heading", { name: "Мурат Сейтов" })).toBeVisible();
    await dinara.goto(edit);
    await expect(dinara.getByLabel("Имя")).toHaveValue("Мурат");
    await expect(dinara.getByText("Это ваш несохранённый черновик.")).toHaveCount(0);
    // Второй телефон коллеги тоже предупреждает.
    await dinara.getByLabel("Второй телефон").fill("+7 700 000 77 81");
    await dinara.getByLabel("Имя").click();
    await expect(dinara.getByText("Этого хозяина уже ведёт Айгуль Тлеубаева")).toBeVisible();
    await dinara.evaluate(() => localStorage.clear());
  });

  await test.step("новый клиент сразу получает подбор, свои и чужие квартиры", async () => {
    await dinara.goto("/crm/clients/new");
    await dinara.getByLabel("Имя").fill("Мадина");
    await dinara.getByLabel("Телефон", { exact: true }).fill("+7 700 000 62 11");
    await dinara.getByText("2", { exact: true }).click();
    await dinara.getByText("3", { exact: true }).click();
    await dinara.getByText("Каратауский").click();
    await dinara.getByText("Абайский").click();
    await dinara.getByLabel("Бюджет до, ₸").fill("35");
    await dinara.getByLabel("Площадь от, м²").fill("45");
    await dinara.getByText("Не первый этаж").click();
    await dinara.getByLabel("Заметка").fill("Нужна школа рядом");
    await shot(dinara, "client-new-phone");
    await dinara.getByRole("button", { name: "Сохранить и подобрать" }).click();
    await expect(dinara.getByRole("heading", { name: "Подходящие квартиры: 3" })).toBeVisible();
    await expect(dinara.getByText("До 35\u00a0000\u00a0000\u00a0₸")).toBeVisible();
    await expect(dinara.getByText("2 или 3")).toBeVisible();
    await expect(dinara.getByRole("link", { name: "Позвонить: Айгуль Тлеубаева" })).toHaveCount(2);
    await shot(dinara, "client-card-phone");
  });

  await test.step("статус и правка клиента", async () => {
    await dinara.getByRole("link", { name: "Изменить" }).click();
    await expect(dinara.getByLabel("Каратауский")).toBeChecked();
    await dinara.getByLabel("Бюджет до, ₸").fill("30 000 000");
    await dinara.getByRole("button", { name: "Сохранить и подобрать" }).click();
    await expect(dinara.getByRole("heading", { name: "Подходящие квартиры: 2" })).toBeVisible();
    await dinara.goto("/crm/clients");
    await expect(dinara.getByText("Подходит: 2")).toBeVisible();
    await shot(dinara, "clients-phone");
    await dinara.getByRole("link", { name: "Мадина" }).click();
    await dinara.getByLabel("Статус").selectOption("found");
    await expect(dinara.getByLabel("Статус")).toBeEnabled();
    await dinara.goto("/crm/clients?status=found");
    await expect(dinara.getByRole("link", { name: "Нашли, 1" })).toBeVisible();
    await expect(rows(dinara)).toHaveCount(1);
  });

  const client = await dinara.getByRole("link", { name: "Мадина" }).getAttribute("href");

  await test.step("другой агент не видит чужих людей", async () => {
    const aigul = await device(browser, DESKTOP);
    await login(aigul, PEOPLE.aigul.phone, PASSWORD);
    await expect(aigul.getByRole("heading", { name: "Объекты" })).toBeVisible();
    await aigul.goto("/crm/clients");
    await expect(aigul.getByText("Клиентов пока нет.")).toBeVisible();
    await aigul.goto(client!);
    await expect(aigul.getByText("Такой страницы нет")).toBeVisible();
    await aigul.goto("/crm/owners");
    await expect(rows(aigul)).toHaveCount(4);
    await expect(aigul.getByText("Мурат Сейтов")).toHaveCount(0);
    await aigul.goto("/crm/staff/matches");
    await expect(aigul).toHaveURL(/crm\/objects/);
  });

  await test.step("администратор видит всех и совпадения", async () => {
    const admin = await device(browser, DESKTOP);
    await login(admin, PEOPLE.admin.phone, PASSWORD);
    await admin.getByRole("link", { name: "Хозяева" }).click();
    await expect(rows(admin)).toHaveCount(5);
    await shot(admin, "owners");
    await admin.getByRole("link", { name: "Мурат Сейтов" }).click();
    await expect(admin.getByText("Видят внёсший агент и администраторы")).toBeVisible();
    await shot(admin, "owner-card");
    await admin.getByRole("link", { name: "2 комнаты, 57 м²" }).click();
    await admin.getByRole("button", { name: "Сделать общедоступным" }).click();
    await admin.getByRole("button", { name: "Сделать общедоступным" }).click();
    await expect(admin.getByRole("button", { name: "Закрыть от других агентов" })).toBeVisible();
    await admin.goto("/crm/staff");
    await admin.getByRole("link", { name: "Совпадения хозяев, 1" }).click();
    await expect(admin.getByRole("heading", { name: "+7 700 000 77 80" })).toBeVisible();
    await expect(admin.getByText("Агент: Динара Омарова")).toBeVisible();
    await expect(admin.getByText("Агент: Айгуль Тлеубаева")).toBeVisible();
    await shot(admin, "matches");
    await admin.goto("/crm/clients?status=found");
    await shot(admin, "clients");
    await admin.goto(client!);
    await shot(admin, "client-card");
    await admin.goto("/crm/account");
    await admin.getByRole("button", { name: "Қазақша" }).click();
    await expect(admin.getByRole("heading", { name: "Құпиясөзді өзгерту" })).toBeVisible();
    await admin.goto(client!);
    await shot(admin, "client-card-kk");
    await admin.setViewportSize(PHONE);
    await admin.goto("/crm/clients/new");
    await shot(admin, "client-new-kk-phone");
    await admin.goto("/crm/more");
    await shot(admin, "more-kk-phone");
    await admin.goto("/crm/staff/matches");
    await shot(admin, "matches-kk-phone");
  });

  await test.step("общедоступный объект открывает хозяина, подпись об этом говорит", async () => {
    await dinara.goto("/crm/owners");
    await dinara.getByRole("link", { name: "Мурат Сейтов" }).click();
    await expect(dinara.getByText("Видят все агенты: у хозяина есть общедоступный объект")).toBeVisible();
  });
});
