import { expect, test, type Page } from "@playwright/test";
import { createServer, type Server } from "node:http";
import { db, DESKTOP, device, login, PASSWORD, PEOPLE, seedPeople, shot } from "./helpers";

const none = { features: [], appliances: [], tenants: [] };
const TEXT = "Двухкомнатная в Нурсате, Каратауский район, рядом акимат, дом 15А, квартира 48. Четвёртый этаж из девяти, 57 квадратов, монолит 2018 года. Хозяин Марат Сейтов, 8 700 000 45 67, просит 28 с половиной, отдаст за 27. Ремонт свежий, мебель вся, есть балкон.";
const FLAT = {
  deal: null, district: "karatau", street: "Нурсат", landmark: "Рядом акимат", house: "15А", flat: "48", rooms: 2, floor: 4, floors: 9, area: 57, year: 2018, building: "monolith",
  owner_first_name: "Марат", owner_last_name: "Сейтов", owner_phone: "77000004567", price: 28500000, final_price: 27000000, renovation: "fresh", furniture: "full",
  has: { ...none, features: ["balcony"] }, has_not: none, unsure: ["floors"],
};

/** Вместо OpenAI: что «услышано» в следующей записи. */
let next: { text: string; heard: object; status?: number };
let audio = 0;
let server: Server;

test.beforeAll(async () => {
  await seedPeople();
  server = createServer((request, response) => {
    let size = 0;
    request.on("data", (chunk: Buffer) => { size += chunk.length; });
    request.on("end", () => {
      if (request.url === "/audio/transcriptions") audio = size;
      response.writeHead(next.status ?? 200, { "Content-Type": "application/json" });
      response.end(JSON.stringify(request.url === "/responses" ? { output: [{ content: [{ type: "output_text", text: JSON.stringify(next.heard) }] }] } : { text: next.text }));
    });
  });
  await new Promise<void>((resolve) => server.listen(3199, "127.0.0.1", resolve));
});
test.afterAll(() => server.close());

const field = (page: Page, name: string) => page.locator(`form [name="${name}"]`);

async function speak(page: Page, button = "Надиктовать") {
  await page.getByRole("button", { name: button }).click();
  await expect(page.getByRole("timer")).toHaveText("0:01");
}
const finish = (page: Page) => page.getByRole("button", { name: "Готово, заполнить форму" }).click();

test("диктовка заполняет форму, а поверх заполненной меняет только сказанное", async ({ browser }) => {
  const page = await device(browser);
  await login(page, PEOPLE.dinara.phone, PASSWORD);
  await expect(page).toHaveURL(/\/crm/);
  await page.goto("/crm/objects/new");

  await test.step("запись и заполненная форма", async () => {
    next = { text: TEXT, heard: FLAT };
    await speak(page);
    await shot(page, "voice-record-phone");
    await finish(page);
    await expect(page.getByText("Заполнено с голоса, полей: 19. Проверьте отмеченные: 1")).toBeVisible();
    await expect(page.getByText(TEXT)).toBeVisible();
    expect(audio).toBeGreaterThan(1000);
    await expect(field(page, "district")).toHaveValue("karatau");
    await expect(field(page, "price")).toHaveValue(/28.500.000/);
    await expect(field(page, "owner_phone")).toHaveValue("+7 700 000 45 67");
    await expect(field(page, "owner_first_name")).toHaveValue("Марат");
    await expect(field(page, "complex")).toHaveValue("");
    await expect(page.getByRole("button", { name: "Балкон" })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByText("Проверьте: расслышали неточно")).toHaveCount(1);
    await shot(page, "voice-result-phone");
  });

  await test.step("вторая запись дополняет первую: отметка и набранное руками остаются", async () => {
    await field(page, "note").fill("Ключи у соседки.");
    next = { text: "Высота потолков три метра, звонить после шести.", heard: { ceiling: 3, note: "Звонить после шести.", has: none, has_not: none, unsure: [] } };
    await speak(page, "Надиктовать ещё");
    await finish(page);
    await expect(page.getByText("Заполнено с голоса, полей: 21. Проверьте отмеченные: 1")).toBeVisible();
    await expect(page.getByText(TEXT)).toBeVisible();
    await expect(field(page, "note")).toHaveValue("Ключи у соседки.\nЗвонить после шести.");
  });

  await test.step("поправил сам, отметка ушла, объект сохраняется", async () => {
    await field(page, "floors").fill("10");
    await expect(page.getByText("Проверьте: расслышали неточно")).toHaveCount(0);
    await page.getByRole("button", { name: "Сохранить объект" }).click();
    await page.waitForURL(/\/crm\/objects\/\d+$/);
  });

  await test.step("в готовом объекте меняется только названное", async () => {
    await page.getByRole("link", { name: "Изменить" }).first().click();
    await page.waitForURL(/edit$/);
    next = { text: "Цена теперь 28 миллионов.", heard: { deal: "rent", price: 28000000, has: none, has_not: none, unsure: [] } };
    await speak(page);
    await finish(page);
    await expect(page.getByText("Заполнено с голоса, полей: 1")).toBeVisible();
    await expect(field(page, "price")).toHaveValue(/28.000.000/);
    await expect(field(page, "floors")).toHaveValue("10");
    await expect(field(page, "final_price")).toHaveValue(/27.000.000/);
    // У того же хозяина новый номер: фамилия остаётся.
    next = { text: "У Марата теперь номер 8 700 000 99 99.", heard: { owner_first_name: "Марат", owner_phone: "87000009999", has: none, has_not: none, unsure: [] } };
    await speak(page, "Надиктовать ещё");
    await finish(page);
    await expect(field(page, "owner_phone")).toHaveValue("+7 700 000 99 99");
    await expect(field(page, "owner_last_name")).toHaveValue("Сейтов");
    // Другой номер и другое имя: фамилия прежнего хозяина к новому не попадает.
    next = { text: "Хозяйка теперь Гульнара, 8 700 000 31 08.", heard: { owner_first_name: "Гульнара", owner_phone: "87000003108", has: none, has_not: none, unsure: [] } };
    await speak(page, "Надиктовать ещё");
    await finish(page);
    await expect(field(page, "owner_phone")).toHaveValue("+7 700 000 31 08");
    await expect(field(page, "owner_first_name")).toHaveValue("Гульнара");
    await expect(field(page, "owner_last_name")).toHaveValue("");
  });

  await test.step("по-казахски", async () => {
    await page.context().addCookies([{ name: "lang", value: "kk", url: "http://localhost:3100" }]);
    await page.goto("/crm/objects/new?deal=rent");
    await speak(page, "Айтып жазу");
    await shot(page, "voice-record-kk-phone");
    next = { text: "Екі бөлмелі пәтер, айына 180 мың.", heard: { rooms: 2, price: 180000, has: none, has_not: none, unsure: ["price"] } };
    await page.getByRole("button", { name: "Дайын, форманы толтыру" }).click();
    await expect(field(page, "rooms")).toHaveValue("2");
    await shot(page, "voice-result-kk-phone");
  });
});

test("сбой не теряет запись, лимит и чужие закрыты", async ({ browser }) => {
  const page = await device(browser, DESKTOP);
  await login(page, PEOPLE.aigul.phone, PASSWORD);
  await expect(page).toHaveURL(/\/crm/);
  await page.goto("/crm/objects/new");

  await test.step("пропал интернет, потом не ответило распознавание, потом получилось", async () => {
    next = { text: TEXT, heard: FLAT };
    await speak(page);
    await shot(page, "voice-record");
    for (let i = 0; i < 4; i++) {
      await page.keyboard.press("Escape");
      await page.waitForTimeout(300);
    }
    await expect(page.getByRole("timer")).toBeVisible();
    await page.context().setOffline(true);
    await finish(page);
    await expect(page.getByText(/Пропал интернет/)).toBeVisible();
    await shot(page, "voice-error");
    await page.context().setOffline(false);
    next.status = 500;
    await page.getByRole("button", { name: "Отправить ещё раз" }).click();
    await expect(page.getByText(/Распознавание не ответило/)).toBeVisible();
    next.status = 200;
    await page.getByRole("button", { name: "Отправить ещё раз" }).click();
    await expect(page.getByText(/Заполнено с голоса/)).toBeVisible();
    // Этого хозяина уже внесла Динара: диктовка предупреждает так же, как ввод руками.
    await expect(page.getByText("Этого хозяина уже ведёт Динара Омарова")).toBeVisible();
    await shot(page, "voice-result");
  });

  await test.step("в тишине слов нет", async () => {
    next = { text: "", heard: {} };
    await speak(page, "Надиктовать ещё");
    await finish(page);
    await expect(page.getByText(/не слышно слов/)).toBeVisible();
    await page.getByRole("button", { name: "Заполнить вручную" }).click();
    await expect(field(page, "rooms")).toHaveValue("2");
  });

  await test.step("60 записей в сутки", async () => {
    const statuses = await page.evaluate(async () => {
      const send = async () => {
        const body = new FormData();
        body.append("audio", new Blob(["x"], { type: "audio/webm" }));
        return (await fetch("/crm/objects/dictate", { method: "POST", body })).status;
      };
      return Promise.all(Array.from({ length: 60 }, send));
    });
    expect(statuses).toContain(429);
    await speak(page, "Надиктовать ещё");
    await finish(page);
    await expect(page.getByText(/диктовки закончились/)).toBeVisible();
  });

  await test.step("гостю закрыто", async () => {
    const guest = await browser.newContext();
    expect((await guest.request.post("/crm/objects/dictate", { multipart: { audio: { name: "a.webm", mimeType: "audio/webm", buffer: Buffer.from("x") } } })).status()).toBe(401);
  });
  expect((await db.from("objects").select("id")).data).toHaveLength(1);
});
