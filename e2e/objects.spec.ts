import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { authEmail } from "../src/lib/phone";
import { clearDatabase, db, DESKTOP, device, login, PHONE, shot } from "./helpers";

const PASSWORD = "parol-dlya-testa";
const PEOPLE = {
  admin: { name: "Руслан Ахметов", phone: "+77000000001", role: "owner" },
  dinara: { name: "Динара Омарова", phone: "+77000003344", role: "agent" },
  aigul: { name: "Айгуль Тлеубаева", phone: "+77000001122", role: "agent" },
} as const;

test.beforeAll(async () => {
  await clearDatabase();
  for (const { name, phone, role } of Object.values(PEOPLE)) {
    const { data, error } = await db.auth.admin.createUser({ email: authEmail(phone), password: PASSWORD, email_confirm: true });
    if (error) throw error;
    await db.from("profiles").insert({ id: data.user.id, full_name: name, phone, role });
    await db.from("staff_access").insert({ user_id: data.user.id, must_change_password: false });
  }
});

/** Снимок «с телефона»: внутри метка Exif, как у настоящей камеры. E2E_PHOTOS подставляет фото квартир для снимков экранов. */
async function photos(page: Page, count: number) {
  const folder = process.env.E2E_PHOTOS;
  const files = [];
  for (let i = 1; i <= count; i++) {
    const jpeg = folder ? readFileSync(`${folder}/a${i}.jpg`) : Buffer.from(await page.evaluate((n) => {
      const canvas = Object.assign(document.createElement("canvas"), { width: 2400, height: 1800 });
      const context = canvas.getContext("2d")!;
      context.fillStyle = `hsl(${n * 70} 50% 60%)`;
      context.fillRect(0, 0, 2400, 1800);
      return canvas.toDataURL("image/jpeg").split(",")[1]!;
    }, i), "base64");
    const exif = Buffer.from("Exif\0\0GPS-42.3417-69.5901", "latin1");
    const marker = Buffer.from([0xff, 0xe1, 0, exif.length + 2]);
    files.push({ name: `foto-${i}.jpg`, mimeType: "image/jpeg", buffer: Buffer.concat([jpeg.subarray(0, 2), marker, exif, jpeg.subarray(2)]) });
  }
  return files;
}

const field = (page: Page, name: string) => page.locator(`form [name="${name}"]`);

test("объект: форма, черновик, фото, кто что видит", async ({ browser }) => {
  const dinara = await device(browser);
  const aigul = await device(browser, DESKTOP);
  const admin = await device(browser, DESKTOP);

  await test.step("пустой список зовёт добавить, форма говорит, чего не хватает", async () => {
    await login(dinara, PEOPLE.dinara.phone, PASSWORD);
    await expect(dinara.getByText("Вы ещё не добавили ни одного объекта.")).toBeVisible();
    await shot(dinara, "objects-empty-phone");
    await dinara.getByRole("link", { name: "Добавить" }).click();
    await expect(dinara.getByText("Чтобы сохранить, заполните")).toBeVisible();
    await dinara.getByRole("button", { name: "Сохранить объект" }).click();
    await expect(dinara.getByText("Проверьте отмеченные поля.")).toBeVisible();
    await expect(field(dinara, "district")).toHaveAttribute("aria-invalid", "true");
  });

  await test.step("черновик переживает закрытие страницы", async () => {
    await field(dinara, "owner_phone").fill("8 700 000 45 67");
    await field(dinara, "owner_first_name").fill("Марат");
    await field(dinara, "owner_last_name").fill("Сейтов");
    await field(dinara, "district").selectOption("karatau");
    await field(dinara, "street").fill("мкр Нурсат, 15А");
    await expect(dinara.getByText(/Похоже на номер дома/)).toBeVisible();
    await field(dinara, "street").fill("мкр Нурсат");
    await expect(dinara.getByText(/Похоже на номер дома/)).toBeHidden();
    await dinara.goto("/crm/objects");
    await dinara.goto("/crm/objects/new");
    await expect(dinara.getByText("Это ваш несохранённый черновик.")).toBeVisible();
    await expect(field(dinara, "owner_phone")).toHaveValue("+7 700 000 45 67");
    await expect(field(dinara, "street")).toHaveValue("мкр Нурсат");
  });

  await test.step("объект с фото сохраняется, съёмочные данные из фото уходят", async () => {
    const values = {
      complex: "Нур Сити", landmark: "Рядом акимат", house: "15А", entrance: "2", flat: "48", rooms: "2", area: "57", floor: "4", floors: "9",
      kitchen_area: "11", year: "2018", ceiling: "2,8", price: "28500000", final_price: "27000000", note: "Ключи у соседки, звонить после 18:00.",
      description: "Светлая квартира после ремонта, окна выходят во двор.",
    };
    for (const [name, value] of Object.entries(values)) await field(dinara, name).fill(value);
    for (const [name, value] of Object.entries({ bathroom: "separate", lift: "yes", housing_class: "comfort", building: "monolith", renovation: "fresh", furniture: "full" })) await field(dinara, name).selectOption(value);
    await dinara.getByRole("button", { name: "Балкон" }).click();
    await dinara.getByRole("button", { name: "Комнаты изолированы" }).click();
    await expect(field(dinara, "price")).toHaveValue("28\u00a0500\u00a0000");
    await expect(dinara.getByText("500\u00a0000\u00a0₸ за м²")).toBeVisible();
    await dinara.locator("input[type=file]").setInputFiles(await photos(dinara, 5));
    await expect(dinara.locator(".photos img")).toHaveCount(5);
    await dinara.locator(".photos li").nth(1).getByRole("button", { name: "Сдвинуть левее" }).click();
    await dinara.locator(".photos li").nth(4).getByRole("button", { name: "Убрать фото" }).click();
    await expect(dinara.getByText("Можно сохранять")).toBeVisible();
    await shot(dinara, "form-phone");
    await dinara.getByRole("button", { name: "Сохранить объект" }).click();
    await expect(dinara.getByRole("heading", { name: /^Объект \d+$/ })).toBeVisible({ timeout: 30_000 });
    await expect(dinara.getByText("Марат Сейтов")).toBeVisible();
    await expect(dinara.getByText("27\u00a0000\u00a0000\u00a0₸")).toBeVisible();
    await expect(dinara.locator(".gal img")).toHaveCount(4);
    await shot(dinara, "own-phone");

    const { data: rows } = await db.from("object_photos").select("id, object_id, width").order("position");
    expect(rows).toHaveLength(4);
    const file = await db.storage.from("photos").download(`${rows![0]!.object_id}/${rows![0]!.id}.jpg`);
    const bytes = Buffer.from(await file.data!.arrayBuffer());
    expect(bytes.includes("Exif")).toBe(false);
    expect(bytes.length).toBeLessThan(420_000);
    await dinara.goto("/crm/objects/new");
    await expect(dinara.getByText("Это ваш несохранённый черновик.")).toBeHidden();
  });
  const id = (await db.from("objects").select("id").single()).data!.id as number;
  const card = `/crm/objects/${id}`;

  await test.step("чужой агент видит объект и фото, но не хозяина и не адрес", async () => {
    await login(aigul, PEOPLE.aigul.phone, PASSWORD);
    await expect(aigul.getByText("Контакты закрыты")).toBeAttached();
    await shot(aigul, "objects");
    await aigul.getByRole("link", { name: "2 комнаты, 57 м²" }).click();
    await expect(aigul.getByText("Объект ведёт Динара Омарова")).toBeVisible();
    await expect(aigul.getByText("Хозяин и телефон")).toBeVisible();
    await shot(aigul, "other");
    const html = await (await aigul.request.get(card)).text();
    for (const secret of ["Сейтов", "0004567", "000 45 67", "15А", "соседки", "27\u00a0000", "27000000"]) expect(html, secret).not.toContain(secret);
    await expect(aigul.getByRole("link", { name: "Изменить" })).toBeHidden();
    await aigul.goto(`${card}/edit`);
    await expect(aigul).toHaveURL(new RegExp(`${card}$`));
    await aigul.getByRole("button", { name: "Открыть фото 1" }).click();
    await aigul.keyboard.press("ArrowRight");
    await expect(aigul.getByText("2 / 4")).toBeVisible();
    await shot(aigul, "viewer");
    await aigul.getByRole("button", { name: "Закрыть" }).click();
  });

  await test.step("телефон хозяина уже есть у коллеги: видно только имя коллеги", async () => {
    await aigul.goto("/crm/objects/new");
    await field(aigul, "owner_phone").fill("+7 700 000 45 67");
    await field(aigul, "owner_first_name").focus();
    await expect(aigul.getByText("Этого хозяина уже ведёт Динара Омарова")).toBeVisible();
    await expect(field(aigul, "owner_first_name")).toHaveValue("");
    await shot(aigul, "duplicate");
  });

  await test.step("запись для аренды создаётся из продажи, вместе с фото", async () => {
    await dinara.goto(card);
    await dinara.getByRole("link", { name: "Создать запись для аренды" }).click();
    await expect(dinara.getByText(`Скопировано из объекта ${id}.`)).toBeVisible();
    await expect(field(dinara, "house")).toHaveValue("15А");
    await field(dinara, "price").fill("180000");
    await field(dinara, "deposit").fill("180000");
    await dinara.getByRole("button", { name: "Холодильник" }).click();
    await shot(dinara, "form-rent-phone");
    await dinara.getByRole("button", { name: "Сохранить объект" }).click();
    await expect(dinara.getByText("180\u00a0000\u00a0₸ в месяц").first()).toBeVisible({ timeout: 30_000 });
    await expect(dinara.locator(".gal img")).toHaveCount(4);
    expect((await db.from("owners").select("id")).data).toHaveLength(1);
  });

  await test.step("правка: черновик, смена телефона хозяина, цена, порядок фото, статус", async () => {
    await dinara.goto(`${card}/edit`);
    await field(dinara, "price").fill("27900000");
    await dinara.goto("/crm/objects");
    await dinara.goto(`${card}/edit`);
    await expect(dinara.getByText("Это ваш несохранённый черновик.")).toBeVisible();
    await expect(field(dinara, "price")).toHaveValue(/27.?900.?000/);
    // Телефон другого своего хозяина: имя подставляется его, а не остаётся прежним.
    const { agent_id } = (await db.from("objects").select("agent_id").eq("id", id).single()).data!;
    await db.from("owners").insert({ agent_id, phone: "+77000005678", first_name: "Асель", last_name: "Нурова" });
    await field(dinara, "owner_phone").fill("+7 700 000 56 78");
    await field(dinara, "price").focus();
    await expect(field(dinara, "owner_first_name")).toHaveValue("Асель");
    // Вернули прежний телефон и сразу сохранили: Марат остаётся Маратом.
    await field(dinara, "owner_phone").fill("+7 700 000 45 67");
    await dinara.locator(".photos li").first().getByRole("button", { name: "Убрать фото" }).click();
    await field(dinara, "owner_phone").press("Enter");
    await expect(dinara.getByText("27\u00a0900\u00a0000\u00a0₸").first()).toBeVisible();
    expect((await db.from("owners").select("first_name, last_name").order("id")).data).toEqual([
      { first_name: "Марат", last_name: "Сейтов" }, { first_name: "Асель", last_name: "Нурова" },
    ]);
    await expect(dinara.locator(".gal img")).toHaveCount(3);
    await dinara.getByLabel("Статус").selectOption("closed");
    await expect(dinara.getByLabel("Статус")).toBeEnabled();
    await dinara.goto("/crm/objects?scope=mine");
    await expect(dinara.getByText("Продан")).toBeVisible();
    await shot(dinara, "objects-phone");
  });

  await test.step("администратор видит всё и открывает объект всем", async () => {
    await login(admin, PEOPLE.admin.phone, PASSWORD);
    await expect(admin.getByRole("heading", { name: "Объекты" })).toBeVisible();
    await admin.goto(card);
    await expect(admin.getByText("Марат Сейтов")).toBeVisible();
    await shot(admin, "own");
    await admin.getByRole("button", { name: "Сделать общедоступным" }).click();
    await admin.getByRole("button", { name: "Сделать общедоступным" }).click();
    await expect(admin.getByText("Общедоступный объект")).toBeVisible();
    await aigul.goto(card);
    await expect(aigul.getByText("Марат Сейтов")).toBeVisible();
    await expect(aigul.getByText("+7 700 000 33 44")).toBeVisible();
    await shot(aigul, "shared");
    await aigul.getByRole("link", { name: "Изменить" }).click();
    await field(aigul, "price").fill("26000000");
    await shot(aigul, "form");
    await aigul.getByRole("button", { name: "Сохранить объект" }).click();
    await expect(aigul.getByText("26\u00a0000\u00a0000\u00a0₸").last()).toBeVisible();
    await admin.goto(card);
    await admin.getByRole("button", { name: "Закрыть от других агентов" }).click();
    await admin.getByRole("button", { name: "Закрыть от других агентов" }).click();
    await expect(admin.getByText("Общедоступный объект")).toBeHidden();
    await aigul.goto(card);
    await expect(aigul.getByText("Марат Сейтов")).toBeHidden();
  });

  await test.step("казахский", async () => {
    await dinara.goto("/crm/account");
    await dinara.getByRole("button", { name: "Қазақша" }).click();
    await expect(dinara.getByRole("heading", { name: "Құпиясөзді өзгерту" })).toBeVisible();
    await dinara.goto(card);
    await expect(dinara.getByText("2 бөлме, 57 м², 4-қабат, барлығы 9").first()).toBeVisible();
    await shot(dinara, "own-kk-phone");
    await dinara.goto("/crm/objects");
    await shot(dinara, "objects-kk-phone");
    await dinara.goto(`${card}/edit`);
    await expect(field(dinara, "price")).toHaveValue("26\u00a0000\u00a0000");
    await dinara.setViewportSize(DESKTOP);
    await shot(dinara, "form-kk");
    await dinara.setViewportSize(PHONE);
    await shot(dinara, "form-kk-phone");
  });
});
