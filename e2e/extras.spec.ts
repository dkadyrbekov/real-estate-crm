import { expect, test, type Page } from "@playwright/test";
import { existsSync, readFileSync } from "node:fs";
import { db, DESKTOP, device, login, PASSWORD, PEOPLE, PHONE, seedPeople, shot } from "./helpers";

test.beforeAll(seedPeople);

const field = (page: Page, name: string) => page.locator(`form [name="${name}"]`);
const pdf = Buffer.from("%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[]/Count 0>>endobj trailer<</Root 1 0 R>>");
/** Снимок с телефона: место съёмки лежит в служебном блоке. E2E_PHOTOS подставляет настоящий ролик для снимков экранов. */
function video() {
  const real = `${process.env.E2E_PHOTOS}/tour.webm`;
  if (existsSync(real)) return { name: "tour.webm", mimeType: "video/webm", buffer: readFileSync(real) };
  const body = Buffer.from("moov\xa9xyz+42.3417+069.5901/", "latin1");
  const head = Buffer.alloc(4);
  head.writeUInt32BE(body.length + 4);
  return { name: "IMG_0001.mp4", mimeType: "video/mp4", buffer: Buffer.concat([head, body]) };
}

test("видео, документы и ссылки: добавить, кто что видит, убрать", async ({ browser }) => {
  const dinara = await device(browser);
  const aigul = await device(browser, DESKTOP);
  await login(dinara, PEOPLE.dinara.phone, PASSWORD);
  await expect(dinara).toHaveURL(/\/crm/);
  await dinara.goto("/crm/objects/new");
  let id = "";

  await test.step("новый объект с видео, документом и ссылкой", async () => {
    await field(dinara, "owner_phone").fill("8 700 000 45 67");
    await field(dinara, "district").selectOption("karatau");
    await field(dinara, "rooms").fill("2");
    await field(dinara, "price").fill("28500000");
    await dinara.getByLabel("Прикрепить документ").setInputFiles({ name: "page.html", mimeType: "text/html", buffer: Buffer.from("x") });
    await expect(dinara.getByText("Подойдёт PDF, фото, Word или Excel.")).toBeVisible();
    await dinara.getByLabel("Прикрепить документ").setInputFiles({ name: "Техпаспорт.pdf", mimeType: "application/pdf", buffer: pdf });
    await dinara.getByLabel("Добавить видео").setInputFiles(video());
    await dinara.getByRole("button", { name: "Добавить ссылку" }).click();
    await dinara.getByLabel("Адрес ссылки").fill("ролик");
    await dinara.getByRole("button", { name: "Добавить", exact: true }).click();
    await expect(dinara.getByText(/Проверьте адрес/)).toBeVisible();
    await dinara.getByLabel("Адрес ссылки").fill("instagram.com/reel/1");
    await dinara.getByLabel("Название").fill("Ролик у блогера");
    await dinara.getByLabel("Название").press("Enter");
    await expect(dinara.getByText("Ролик у блогера")).toBeVisible();
    await shot(dinara, "extras-form-phone");
    await dinara.getByRole("button", { name: "Сохранить объект" }).click();
    await dinara.waitForURL(/\/crm\/objects\/\d+$/);
    id = dinara.url().split("/").pop()!;
  });

  await test.step("свой агент видит всё, документ открывается", async () => {
    await expect(dinara.locator("video")).toHaveCount(1);
    await expect(dinara.getByRole("link", { name: "Ролик у блогера" })).toHaveAttribute("href", "https://instagram.com/reel/1");
    const href = await dinara.getByRole("link", { name: "Техпаспорт.pdf" }).getAttribute("href");
    const opened = await dinara.request.get(href!);
    expect(opened.headers()["content-type"]).toContain("application/pdf");
    await shot(dinara, "extras-own-phone");
    await login(aigul, PEOPLE.aigul.phone, PASSWORD);
    await expect(aigul).toHaveURL(/\/crm/);
    expect((await aigul.request.get(href!)).status()).toBe(404);
  });

  await test.step("место съёмки в видео стёрто", async () => {
    const { data } = await db.storage.from("videos").list(id);
    const file = await db.storage.from("videos").download(`${id}/${data![0]!.name}`);
    expect(Buffer.from(await file.data!.arrayBuffer()).toString("latin1")).not.toContain("42.3417");
  });

  await test.step("чужой агент и клиент видят только видео", async () => {
    await aigul.goto(`/crm/objects/${id}`);
    await expect(aigul.locator("video")).toHaveCount(1);
    await expect(aigul.getByText("Техпаспорт.pdf")).toHaveCount(0);
    await expect(aigul.getByText("Ролик у блогера")).toHaveCount(0);
    await shot(aigul, "extras-other");
    const guest = await device(browser, PHONE);
    await guest.goto(`/flats/${id}`);
    await expect(guest.locator("video")).toHaveCount(1);
    expect(await guest.content()).not.toContain("Техпаспорт");
    await shot(guest, "extras-site-phone");
  });

  await test.step("убрать документ: файла в хранилище тоже нет", async () => {
    await dinara.goto(`/crm/objects/${id}/edit`);
    await dinara.getByRole("button", { name: "Убрать: Техпаспорт.pdf" }).click();
    await dinara.getByRole("button", { name: "Сохранить объект" }).click();
    await dinara.waitForURL(/\/crm\/objects\/\d+$/);
    await expect(dinara.getByRole("link", { name: "Ролик у блогера" })).toBeVisible();
    await expect(dinara.getByText("Техпаспорт.pdf")).toHaveCount(0);
    expect((await db.storage.from("documents").list(id)).data).toHaveLength(0);
  });

  await test.step("не загрузилось: объект сохранён, повтор догружает", async () => {
    await dinara.goto(`/crm/objects/${id}/edit`);
    await dinara.getByLabel("Прикрепить документ").setInputFiles({ name: "Договор.pdf", mimeType: "application/pdf", buffer: pdf });
    await dinara.route("**/storage/v1/object/upload/sign/**", (route) => route.abort());
    await dinara.getByRole("button", { name: "Сохранить объект" }).click();
    await expect(dinara.getByText(/не загрузились файлы: 1/)).toBeVisible();
    await dinara.unroute("**/storage/v1/object/upload/sign/**");
    await dinara.getByRole("button", { name: "Сохранить объект" }).click();
    await dinara.waitForURL(/\/crm\/objects\/\d+$/);
    await expect(dinara.getByRole("link", { name: "Договор.pdf" })).toBeVisible();
  });

  await test.step("убранное после неудачного сохранения не остаётся, ссылка без «Добавить» не теряется", async () => {
    await dinara.goto("/crm/objects/new");
    await field(dinara, "owner_phone").fill("8 700 000 45 67");
    await field(dinara, "district").selectOption("karatau");
    await field(dinara, "rooms").fill("1");
    await field(dinara, "price").fill("15000000");
    const file = (name: string) => ({ name, mimeType: "application/pdf", buffer: pdf });
    await dinara.getByLabel("Прикрепить документ").setInputFiles([file("Первый.pdf"), file("Второй.pdf")]);
    // Второй файл уходит в хранилище, но ответ сайта о нём теряется.
    let puts = 0;
    await dinara.route("**/storage/v1/object/upload/sign/**", async (route) => {
      await route.continue();
      if (++puts === 2) await dinara.route("**/crm/objects/new", (lost) => (lost.request().method() === "POST" ? lost.abort() : lost.continue()));
    });
    await dinara.getByRole("button", { name: "Сохранить объект" }).click();
    await expect(dinara.getByText(/не загрузились файлы: 1/)).toBeVisible();
    await dinara.unrouteAll();
    await dinara.getByRole("button", { name: "Убрать: Первый.pdf" }).click();
    await dinara.getByRole("button", { name: "Добавить ссылку" }).click();
    await dinara.getByLabel("Адрес ссылки").fill("youtube.com/watch");
    await dinara.getByRole("button", { name: "Сохранить объект" }).click();
    await dinara.waitForURL(/\/crm\/objects\/\d+$/);
    await expect(dinara.getByRole("link", { name: "Второй.pdf" })).toHaveCount(1);
    await expect(dinara.getByRole("link", { name: "youtube.com" })).toBeVisible();
    await expect(dinara.getByText("Первый.pdf")).toHaveCount(0);
    expect((await db.storage.from("documents").list(dinara.url().split("/").pop())).data).toHaveLength(1);
  });

  await test.step("по-казахски на компьютере", async () => {
    const admin = await device(browser, DESKTOP);
    await login(admin, PEOPLE.admin.phone, PASSWORD);
    await expect(admin).toHaveURL(/\/crm/);
    await admin.context().addCookies([{ name: "lang", value: "kk", url: "http://localhost:3100" }]);
    await admin.goto(`/crm/objects/${id}`);
    await shot(admin, "extras-admin-kk");
    await admin.goto(`/crm/objects/${id}/edit`);
    await expect(admin.getByText("Құжат тіркеу")).toBeVisible();
    await shot(admin, "extras-form-kk");
  });
});
