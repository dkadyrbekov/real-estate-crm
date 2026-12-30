import { describe, expect, it } from "vitest";
import { parseVcard, toContact } from "./contact";

describe("контакт из телефона", () => {
  it("имя и фамилия, номера приводятся к одному виду и не повторяются", () => {
    expect(toContact("Марат Сейтов", ["8 (700) 000-45-67", "+77000004567", "+7 700 000 45 68"])).toEqual({ first_name: "Марат", last_name: "Сейтов", phone: "+7 700 000 45 67", phone2: "+7 700 000 45 68" });
  });
  it("подпись вместо имени остаётся целиком, казахстанский номер идёт первым", () => {
    expect(toContact("Марат 2-комн Нурсат", ["+1 202 555 0100", "87000004567"])).toEqual({ first_name: "Марат 2-комн Нурсат", last_name: "", phone: "+7 700 000 45 67", phone2: "" });
  });
  it("нет казахстанского номера: показываем какой есть", () => {
    expect(toContact("", ["+1 202 555 0100"]).phone).toBe("+1 202 555 0100");
    expect(toContact("Марат", []).phone).toBe("");
  });
});

describe("файл контакта", () => {
  it("карточка iPhone: перенос строк, экранирование, номера с метками", () => {
    const card = ["BEGIN:VCARD", "VERSION:3.0", "N:Сейтов;Марат\\, хо", " зяин;;;", "FN:Марат Сейтов", "NOTE:TEL: не номер", "TEL;type=CELL;type=VOICE;type=pref:8 700 000 45 67", "item1.TEL:+7 (700) 000-45-68", "END:VCARD", "BEGIN:VCARD", "N:Другой;;;;", "TEL:87000009999", "END:VCARD"].join("\r\n");
    expect(parseVcard(card)).toEqual({ first_name: "Марат, хозяин", last_name: "Сейтов", phone: "+7 700 000 45 67", phone2: "+7 700 000 45 68" });
  });
  it("без N берём FN, не карточку не читаем", () => {
    expect(parseVcard("BEGIN:VCARD\nN:;;;;\nFN:Марат\nTEL:87000004567\nEND:VCARD")?.first_name).toBe("Марат");
    expect(parseVcard("имя,телефон")).toBeNull();
  });
});
