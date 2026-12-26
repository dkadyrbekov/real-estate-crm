import { describe, expect, it } from "vitest";
import { kk } from "@/i18n/kk";
import { ru } from "@/i18n/ru";
import { changeText } from "./history";

const plain = (text: string) => text.replace(/\u00a0/g, " ");

describe("история объекта", () => {
  it("говорит, что изменилось", () => {
    const say = (change: Parameters<typeof changeText>[2]) => plain(changeText(ru, "rent", change));
    expect(say({ event: "price", data: { from: 200_000, to: 180_000 } })).toBe("Цена снижена с 200 000 ₸ до 180 000 ₸");
    expect(say({ event: "price", data: { from: 180_000, to: 200_000 } })).toBe("Цена повышена с 180 000 ₸ до 200 000 ₸");
    expect(say({ event: "status", data: { to: "closed" } })).toBe("Статус: сдан");
    expect(say({ event: "fields", data: { fields: ["landmark", "owner", "final_price", "kitchen_area"] } })).toBe("Изменено: кухня, окончательная цена, ориентир, хозяин");
    expect(say({ event: "photo_added", data: { count: 4 } })).toBe("Добавлены фото: 4");
    expect(say({ event: "document_removed", data: { count: 1 } })).toBe("Убраны документы: 1");
  });
  it("знает названия всех полей на обоих языках", () => {
    const fields = ["district", "complex", "street", "landmark", "rooms", "floor", "floors", "area", "kitchen_area", "year", "ceiling", "housing_class", "building",
      "renovation", "furniture", "bathroom", "lift", "exchange", "features", "appliances", "tenants", "utilities", "available_from", "deposit", "description",
      "house", "entrance", "flat", "final_price", "note", "owner"];
    for (const t of [ru, kk]) expect(changeText(t, "sale", { event: "fields", data: { fields } })).not.toMatch(/[a-z]{3}/);
  });
});
