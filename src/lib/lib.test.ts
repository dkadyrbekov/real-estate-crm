import { describe, expect, it } from "vitest";
import { deviceLabel } from "./device-label";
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
