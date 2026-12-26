import { expect, test, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { db, DESKTOP, device, login, PASSWORD, PEOPLE, PHONE, seedPeople, shot } from "./helpers";

let ids: Awaited<ReturnType<typeof seedPeople>>;
const objects: number[] = [];
const PIXEL = Buffer.from("/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQH/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AVN//2Q==", "base64");

/** Динара: две квартиры одного хозяина и клиент. */
test.beforeAll(async () => {
  ids = await seedPeople();
  const must = async <T,>(query: PromiseLike<{ data: T; error: unknown }>) => {
    const { data, error } = await query;
    if (error) throw error;
    return data as NonNullable<T>;
  };
  const owner = await must(db.from("owners").insert({ agent_id: ids.dinara, phone: "+77000004567", first_name: "Марат", last_name: "Сейтов" }).select("id").single());
  for (const [i, extra] of [{ deal: "sale", price: 29_200_000, complex: "Нур Сити" }, { deal: "rent", price: 180_000, complex: "Шымкент Сити" }].entries()) {
    const { id } = await must(db.from("objects").insert({ agent_id: ids.dinara, district: "karatau", rooms: 2, area: 57, floor: 4, floors: 9, ...extra }).select("id").single());
    await must(db.from("object_private").insert({ object_id: id, owner_id: owner.id, house: "15А", flat: "48" }).select("object_id"));
    const photo = randomUUID();
    const file = process.env.E2E_PHOTOS ? readFileSync(`${process.env.E2E_PHOTOS}/a${i + 1}.jpg`) : PIXEL;
    for (const name of [photo, `${photo}_s`]) await must(db.storage.from("photos").upload(`${id}/${name}.jpg`, file, { contentType: "image/jpeg" }));
    await must(db.from("object_photos").insert({ id: photo, object_id: id, width: 1200, height: 900 }).select("id"));
    objects.push(id);
  }
  await must(db.from("clients").insert({ agent_id: ids.dinara, phone: "+77000006211", first_name: "Мадина", last_name: "Алиева", deal: "sale" }).select("id"));
});

const both = async (page: Page, name: string) => {
  await page.setViewportSize(PHONE);
  await shot(page, `${name}-phone`);
  await page.setViewportSize(DESKTOP);
  await shot(page, name);
};
/** Кнопка раскрывает вопрос, вторая с тем же названием подтверждает. */
const confirm = async (page: Page, name: string, look?: string) => {
  await page.getByRole("button", { name, exact: true }).click();
  if (look) await shot(page, look);
  await page.getByRole("button", { name, exact: true }).click();
};

test("увольнение, решение о записях, история, смена агента и удаление", async ({ browser }) => {
  const [admin, dinara, aigul] = [await device(browser, DESKTOP), await device(browser), await device(browser, DESKTOP)];
  const [sale, rent] = objects as [number, number];
  await login(admin, PEOPLE.admin.phone, PASSWORD);
  await login(dinara, PEOPLE.dinara.phone, PASSWORD);
  await login(aigul, PEOPLE.aigul.phone, PASSWORD);
  for (const page of [admin, dinara, aigul]) await expect(page.getByRole("heading", { name: "Объекты" })).toBeVisible();

  await test.step("история видна тем, кто правит объект", async () => {
    await dinara.goto(`/crm/objects/${sale}/edit`);
    await dinara.locator('form [name="price"]').fill("28500000");
    await dinara.locator('form [name="landmark"]').fill("Рядом акимат");
    await dinara.getByRole("button", { name: "Сохранить объект" }).click();
    await expect(dinara.getByText(/Цена снижена с 29\s200\s000\s₸ до 28\s500\s000\s₸/)).toBeVisible();
    await expect(dinara.getByText("Изменено: ориентир")).toBeVisible();
    await shot(dinara, "history-phone");
    await aigul.goto(`/crm/objects/${sale}`);
    await expect(aigul.getByRole("link", { name: "Позвонить" })).toBeVisible();
    await expect(aigul.getByText("История изменений")).toBeHidden();
  });

  await test.step("уволенный теряет доступ сразу, записи закрыты", async () => {
    await admin.goto(`/crm/staff/${ids.dinara}`);
    await confirm(admin, "Отметить уволенным", "dismiss-ask");
    await expect(admin.getByText("Объектов: 2, хозяев: 1, клиентов: 1")).toBeVisible();
    await both(admin, "dismissed");
    await dinara.reload();
    await expect(dinara).toHaveURL(/\/login$/);
    await login(dinara, PEOPLE.dinara.phone, PASSWORD);
    await expect(dinara.getByText("Доступ закрыт. Обратитесь к администратору.")).toBeVisible();
    await admin.goto("/crm/staff");
    await expect(admin.getByRole("link", { name: "Решить, что с ними" })).toBeVisible();
    await both(admin, "staff-dismissed");
    await aigul.reload();
    await expect(aigul.getByText("Агент больше не работает: Динара Омарова")).toBeVisible();
    await expect(aigul.getByRole("link", { name: "Позвонить" })).toBeHidden();
    await shot(aigul, "object-gone");
  });

  await test.step("открыть всем и закрыть обратно", async () => {
    await admin.getByRole("link", { name: "Решить, что с ними" }).click();
    await admin.getByRole("button", { name: "Открыть всем" }).click();
    await expect(admin.getByText("Записи открыты всем агентам.")).toBeVisible();
    await expect(admin.getByRole("radio", { name: /Закрыть от агентов/ })).toBeChecked();
    await aigul.goto("/crm/clients");
    await aigul.getByRole("link", { name: "Мадина Алиева" }).click();
    await expect(aigul.getByText("Видят все агенты: администратор открыл эту запись")).toBeVisible();
    await shot(aigul, "client-shared");
    await aigul.getByRole("link", { name: "Изменить" }).click();
    await expect(aigul.getByText("Видят все агенты: администратор открыл эту запись").first()).toBeVisible();
    await aigul.goto(`/crm/objects/${sale}`);
    await expect(aigul.getByText("Марат Сейтов")).toBeVisible();
    await expect(aigul.getByText("Объект открыт всем агентам")).toBeVisible();
    // Закрыли один объект: карточка говорит, что открыто не всё, и даёт все три выбора.
    await admin.goto(`/crm/objects/${rent}`);
    await confirm(admin, "Закрыть от других агентов");
    await expect(admin.getByRole("button", { name: "Сделать общедоступным" })).toBeVisible();
    await admin.goto(`/crm/staff/${ids.dinara}`);
    await expect(admin.getByText("Закрыто от других агентов записей: 1 из 4.")).toBeVisible();
    await expect(admin.getByRole("radio")).toHaveCount(3);
    await shot(admin, "records-mixed");
    await admin.getByText("Закрыть от агентов").click();
    await admin.getByRole("button", { name: "Закрыть", exact: true }).click();
    await expect(admin.getByText("Записи закрыты.", { exact: true })).toBeVisible();
    await aigul.reload();
    await expect(aigul.getByText("Марат Сейтов")).toBeHidden();
  });

  await test.step("передать одному агенту", async () => {
    await admin.getByText("Передать одному агенту").click();
    await expect(admin.getByLabel("Кому").locator("option")).toHaveText(["Выберите агента", "Айгуль Тлеубаева", "Руслан Ахметов"]);
    await admin.getByLabel("Кому").selectOption({ label: "Айгуль Тлеубаева" });
    await both(admin, "transfer-records");
    await admin.getByRole("button", { name: "Передать записи" }).click();
    await expect(admin.getByText("Своих записей у него нет.")).toBeVisible();
    await aigul.goto("/crm/owners");
    await expect(aigul.getByRole("link", { name: "Марат Сейтов" })).toBeVisible();
    await aigul.goto(`/crm/objects/${sale}`);
    await expect(aigul.getByText("Новый агент: Айгуль Тлеубаева")).toBeVisible();
  });

  await test.step("вернуть доступ", async () => {
    await confirm(admin, "Вернуть доступ");
    await expect(admin.getByRole("button", { name: "Отметить уволенным" })).toBeVisible();
    await login(dinara, PEOPLE.dinara.phone, PASSWORD);
    await expect(dinara.getByRole("heading", { name: "Объекты" })).toBeVisible();
  });

  await test.step("один объект: сменить агента", async () => {
    await admin.goto(`/crm/objects/${rent}`);
    await admin.getByRole("button", { name: "Сменить агента" }).click();
    await admin.getByLabel("Новый агент").selectOption({ label: "Динара Омарова" });
    await both(admin, "object-agent");
    await admin.getByRole("button", { name: "Сменить агента" }).click();
    await expect(admin.getByText("Объект ведёт Динара Омарова")).toBeVisible();
    await dinara.goto(`/crm/objects/${rent}`);
    await expect(dinara.getByText("Марат Сейтов")).toBeVisible();
    await expect(dinara.getByRole("button", { name: "Удалить насовсем" })).toBeHidden();
  });

  await test.step("удалить насовсем вместе с файлами", async () => {
    await admin.goto(`/crm/objects/${sale}`);
    await confirm(admin, "Удалить насовсем", "object-delete");
    await expect(admin).toHaveURL(/\/crm\/objects$/);
    await admin.goto(`/crm/objects/${sale}`);
    await expect(admin.getByText("Такой страницы нет")).toBeVisible();
    expect((await db.storage.from("photos").list(String(sale))).data).toEqual([]);
    expect((await db.storage.from("photos").list(String(rent))).data).toHaveLength(2);
  });

  await test.step("казахский", async () => {
    await admin.goto("/crm/account");
    await admin.getByRole("button", { name: "Қазақша" }).click();
    await expect(admin.getByRole("heading", { name: "Құпиясөзді өзгерту" })).toBeVisible();
    await admin.goto(`/crm/objects/${rent}`);
    await expect(admin.getByText("Өзгерістер тарихы")).toBeVisible();
    await both(admin, "history-kk");
    await admin.goto(`/crm/staff/${ids.dinara}`);
    await confirm(admin, "Жұмыстан шықты деп белгілеу");
    await expect(admin.getByText("Барлық агентке ашу")).toBeVisible();
    await both(admin, "dismissed-kk");
  });
});
