import { describe, expect, it } from "vitest";
import { deviceLabel } from "./device-label";
import { applyHeard, type Heard } from "./dictation";
import { SCHEMA } from "./dictation-prompt";
import { parseClient, readNumber } from "./person";
import { cleanLink, fileExt, linkName } from "./extras";
import { stripLocation } from "./strip-location";
import { countFilters, parseFilters, toQuery } from "./filters";
import { emptyValues, groups, leaks, parseObject, toValues, type Values } from "./object";
import { authEmail, formatPhone, parsePhone } from "./phone";
import { tempPassword } from "./temp-password";

describe("телефон", () => {
  it("приводит разные записи к одному виду", () => {
    for (const input of ["+7 700 123 45 67", "8 (700) 123-45-67", "77001234567", "700 123 45 67"]) {
      expect(parsePhone(input), input).toBe("+77001234567");
    }
  });
  it("не принимает не номер", () => {
    for (const input of ["", "12345", "+7 495 123 45 67", "8700123456789"]) expect(parsePhone(input), input).toBeNull();
  });
  it("показывает с пробелами и даёт служебный адрес", () => {
    expect(formatPhone("+77001234567")).toBe("+7 700 123 45 67");
    expect(authEmail("+77001234567")).toBe("77001234567@staff.kvartal.internal");
  });
});

describe("подпись устройства", () => {
  it.each([
    ["Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36", "Chrome, Windows"],
    ["Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0 Mobile/15E148 Safari/604.1", "Safari, iPhone"],
    ["Mozilla/5.0 (Linux; Android 15; SM-S921B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/28.0 Chrome/130.0.0.0 Mobile Safari/537.36", "Samsung Internet, Android"],
    [null, "Неизвестное устройство"],
  ])("%s", (ua, label) => expect(deviceLabel(ua)).toBe(label));
});

it("временный пароль не короче своего и каждый раз новый", () => {
  expect(tempPassword()).toMatch(/^[a-z2-9]{4}-[a-z2-9]{4}-[a-z2-9]{4}$/);
  expect(new Set(Array.from({ length: 50 }, tempPassword)).size).toBe(50);
});

describe("форма объекта", () => {
  const filled = (patch: Partial<Values> = {}): Values => ({
    ...emptyValues("sale"), district: "karatau", rooms: "2", price: "28 500 000", owner_phone: "8 700 000 45 67", ...patch,
  });
  it("обязательны район, комнаты, цена и хозяин", () => {
    expect(parseObject(emptyValues("sale")).errors).toEqual({ district: "required", rooms: "required", price: "required", owner_phone: "required" });
    expect(parseObject(filled()).errors).toEqual({});
  });
  it("понимает пробелы и запятые, пустое отдаёт как null", () => {
    const { data } = parseObject(filled({ area: "57,5", lift: "no", house: " 15А " }));
    expect(data).toMatchObject({ price: 28_500_000, area: 57.5, lift: false, house: "15А", owner_phone: "+77000004567", floor: null, complex: null });
  });
  it("ловит ошибки", () => {
    const { errors } = parseObject(filled({ floor: "9", floors: "5", area: "много", rooms: "2,5", owner_phone2: "123", year: "18" }));
    expect(errors).toEqual({ floor: "floor", area: "number", rooms: "number", owner_phone2: "phone", year: "number" });
  });
  it("поля продажи не уходят в аренду и наоборот", () => {
    const rent = parseObject(filled({ deal: "rent", final_price: "ерунда", features: ["balcony"], appliances: ["tv", "pool"], deposit: "0" }));
    expect(rent.errors).toEqual({});
    expect(rent.data).toMatchObject({ deposit: 0, appliances: ["tv"] });
    expect(rent.data).not.toHaveProperty("final_price");
    expect(rent.data).not.toHaveProperty("features");
  });
  it("строка из базы возвращается в форму и обратно без потерь", () => {
    const row = { deal: "sale", district: "abay", rooms: 3, price: 41_000_000, area: 84.5, ceiling: 2.75, lift: true, exchange: false, features: ["loggia"], owner_phone: "+77000004567", description: "Дом 1.5 этажа" };
    expect(toValues(row)).toMatchObject({ area: "84,5", ceiling: "2,75", lift: "yes", exchange: "no", description: "Дом 1.5 этажа" });
    expect(parseObject(toValues(row)).data).toMatchObject(row);
  });
  it.each([
    "ул. Байтурсынова, 14", "Нурсат, дом 15А", "Тауке хана 15, 2 подъезд", "Тауке хана, 15-үй", "Кунаева 1234", "мкр Нурсат 15",
  ])("улица «%s» похожа на адрес с домом", (text) => expect(leaks(text, true)).toBe(true));
  it.each(["мкр Нурсат", "18-й микрорайон", "Тауке хана", "11 мкр"])("улица «%s» без номера дома", (text) => expect(leaks(text, true)).toBe(false));
  it.each([
    "Тауке хана 15", "угол Тауке хана, 15А", "д 15", "15-үй", "пәтер 12", "звонить 8 700 123 45 67", "8.700.123.45.67", "8 (7252) 53-12-34", "+77001234567",
  ])("ориентир или описание «%s» выдаёт адрес или телефон", (text) => expect(leaks(text)).toBe(true));
  it.each([
    "Рядом акимат", "Рядом школа 15", "Школа 15, парк Абая", "Светлая квартира 57 м², кухня 11 м², 4 этаж из 9. Ремонт 2024",
    "Цена 28 500 000, торг. До центра 10 минут", "Дом 2018 года, 105 серия", "Екі бөлме, 4-қабат, 57 м²",
  ])("ориентир или описание «%s» ничего не выдаёт", (text) => expect(leaks(text)).toBe(false));
});

describe("фильтры каталога", () => {
  it("читаются из адреса и возвращаются в него без лишнего", () => {
    const query = { deal: "sale", q: "нурсат", sort: "cheap", rooms: ["2", "4"], district: "abay", price_max: "45 000 000", not_first: "1", housing_class: "s105", status: "closed", period: "week" };
    const filters = parseFilters(query);
    expect(filters).toMatchObject({ rooms: ["2", "4"], district: ["abay"], max: { price: 45_000_000 }, not_first: true, select: { housing_class: "s105" }, status: "closed" });
    expect(countFilters(filters)).toBe(7);
    expect(parseFilters(toQuery(filters))).toEqual(filters);
    expect(toQuery(parseFilters({}))).toEqual({ deal: "sale" });
  });
  it("чужие значения отбрасываются, поля продажи не действуют на аренду", () => {
    const filters = parseFilters({ deal: "rent", rooms: ["2),id.gt.(0", "3"], district: "almaty", price_min: "abc", area_min: "-5", agent: "1 or 1=1", building: "brick", features: "balcony", sort: "id" });
    expect(toQuery(filters)).toEqual({ deal: "rent", rooms: ["3"] });
  });
  it("числа подгоняются под то, что примет база", () => {
    const filters = parseFilters({ price_max: "28,5", floor_min: "2.5", floor_max: "99999", year_min: "28 500 000", area_min: "40,5", agent: "-".repeat(36) });
    expect(filters).toMatchObject({ min: { floor: 3, year: 2100, area: 40.5 }, max: { price: 28_500_000, floor: 200 }, agent: undefined });
    expect(parseFilters({ deal: "rent", price_max: "500" }).max.price).toBe(500);
  });
});

describe("клиент", () => {
  it("числа читаются так, как их пишут", () => {
    expect(["35 000 000 ₸", "35.000.000", "35 млн", "28,5 млн", "150.000", "45,5", "35"].map(readNumber)).toEqual([35e6, 35e6, 35e6, 28.5e6, 150_000, 45.5, 35]);
    expect(readNumber("дорого")).toBeNaN();
  });
  it("бюджет в миллионах только у покупки, чужие значения отбрасываются", () => {
    const form = (fields: Record<string, string>) => {
      const data = new FormData();
      for (const [key, value] of Object.entries({ phone: "8 700 000 62 11", ...fields })) data.append(key, value);
      return parseClient(data);
    };
    expect(form({ deal: "sale", price_max: "35", rooms: "4", districts: "almaty" }).data).toMatchObject({ phone: "+77000006211", price_max: 35e6, rooms: [4], districts: [], not_first: false });
    expect(form({ deal: "rent", price_max: "35" }).error).toBe("price");
    expect(form({ deal: "sale", price_max: "35 000" }).error).toBe("price");
    expect(form({ phone2: "123" }).error).toBe("phone2");
  });
});

describe("диктовка", () => {
  const none = { features: [], appliances: [], tenants: [] };
  const heard = (said: Partial<Heard>): Heard => ({ deal: null, has: none, has_not: none, unsure: [], ...said });

  it("сказанное ложится в форму в её виде", () => {
    const { patch, filled, check } = applyHeard(emptyValues("sale"), heard({
      rooms: 2, floor: 4, floors: 9, price: 28500000, district: "karatau", landmark: "Рядом акимат", owner_phone: "87000004567", exchange: "no", complex: null, unsure: ["floors", "complex"],
      has: { ...none, features: ["balcony"] },
    }), true);
    expect(patch).toMatchObject({ rooms: "2", price: groups(28500000), district: "karatau", exchange: "no", features: ["balcony"] });
    expect(patch).not.toHaveProperty("complex");
    expect(filled).toHaveLength(9);
    expect(check).toEqual(["floors"]);
  });
  it("поверх заполненной формы меняет только сказанное", () => {
    const now = { ...emptyValues("sale"), rooms: "3", price: "30 000 000", features: ["balcony", "corner"] };
    const { patch } = applyHeard(now, heard({ price: 28000000, has: { ...none, features: ["parking"] }, has_not: { ...none, features: ["corner"] } }), false);
    expect(Object.keys(patch).sort()).toEqual(["features", "price"]);
    expect(patch.features).toEqual(["balcony", "parking"]);
  });
  it("описание и заметку дополняет, а телефон показывает как в форме", () => {
    const now = { ...emptyValues("sale"), description: "Светлая квартира.", note: "Ключи у соседки." };
    const { patch } = applyHeard(now, heard({ description: "Окна во двор.", note: "Ключи у соседки.", owner_phone2: "87000004568" }), true);
    expect(patch).toMatchObject({ description: "Светлая квартира.\nОкна во двор.", note: "Ключи у соседки.", owner_phone2: "+7 700 000 45 68" });
  });
  it("вид сделки меняет только в новом объекте, а поля чужой сделки не заполняет", () => {
    const rent = heard({ deal: "rent", deposit: 180000 });
    expect(applyHeard(emptyValues("sale"), rent, true).patch).toMatchObject({ deal: "rent", deposit: groups(180000) });
    expect(applyHeard(emptyValues("sale"), rent, false)).toEqual({ patch: {}, filled: [], check: [] });
  });
  it("странное просит проверить: неполный телефон, этаж выше дома", () => {
    expect(applyHeard(emptyValues("sale"), heard({ owner_phone: "8700456", floor: 12, floors: 9 }), true).check).toEqual(expect.arrayContaining(["floor", "owner_phone"]));
  });
  it("строгая схема OpenAI требует перечислить все поля", () => {
    expect(SCHEMA.required).toEqual(Object.keys(SCHEMA.properties));
  });
});

describe("файлы и ссылки", () => {
  it("узнаёт формат по имени и по типу", () => {
    expect(fileExt("video", { name: "IMG_1.MOV", type: "" })).toBe("mov");
    expect(fileExt("document", { name: "скан.JPEG", type: "image/jpeg" })).toBe("jpg");
    expect(fileExt("document", { name: "договор", type: "application/pdf" })).toBe("pdf");
    expect(fileExt("document", { name: "страница.html", type: "text/html" })).toBeNull();
    expect(fileExt("video", { name: "constructor", type: "" })).toBeNull();
  });
  it("дополняет адрес и не пускает опасный", () => {
    expect(cleanLink(" instagram.com/reel/1 ")).toBe("https://instagram.com/reel/1");
    for (const url of ["javascript:alert(1)", "ролик", "", "https://", "data:text/html,x"]) expect(cleanLink(url), url).toBeNull();
    expect(linkName("https://www.youtube.com/watch?v=1")).toBe("youtube.com");
  });
  it("стирает место съёмки из видео, а длину и изображение не трогает", async () => {
    const box = (type: string, body: string) => {
      const bytes = Buffer.alloc(8 + body.length);
      bytes.writeUInt32BE(bytes.length);
      bytes.write(type + body, 4, "latin1");
      return bytes;
    };
    const source = Buffer.concat([box("ftyp", "qt  "), box("mdat", "+42.3417+069.5901/"), box("moov", "\xa9xyz+42.3417+069.5901+506.120/ tail"), Buffer.from("xyz")]);
    const result = Buffer.from(await (await stripLocation(new Blob([source], { type: "video/mp4" }))).arrayBuffer()).toString("latin1");
    expect(result).toHaveLength(source.length);
    expect(result).toContain("mdat+42.3417+069.5901/");
    expect(result).toContain("\xa9xyz+00.0000+000.0000+000.000/ tail");
  });
});
