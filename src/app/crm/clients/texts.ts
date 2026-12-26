import type { Dict } from "@/i18n";
import { decimal, money } from "@/lib/object";
import type { Client } from "@/lib/person";
import { optionText } from "@/lib/object-text";

const or = (t: Dict, words: string[]) => (words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} ${t.clients.or} ${words.at(-1)}`);
const words = (t: Dict, field: "district" | "renovation" | "furniture", keys: string[]) => keys.map((key) => optionText(t, field, key) ?? "");

export const roomsText = (t: Dict, c: Client) => c.rooms.length > 0 && or(t, c.rooms.map((n) => (n === 4 ? t.object.filters.four : String(n))));
export const budgetText = (t: Dict, c: Client) => c.price_max !== null && t.clients.upTo(c.deal === "rent" ? t.object.perMonth(money(c.price_max)) : money(c.price_max));

/** Что ищет, по пунктам. Незаданное не показывается. */
export const wishes = (t: Dict, c: Client): [string, string | false][] => [
  [t.clients.wants, t.clients.deal[c.deal]],
  [t.object.f.rooms, roomsText(t, c)],
  [t.clients.districts, words(t, "district", c.districts).join(", ")],
  [t.clients.budget, budgetText(t, c)],
  [t.clients.area, c.area_min !== null && t.clients.from(t.object.area(decimal(c.area_min)))],
  [t.object.f.floor, [c.not_first && t.clients.notFirst, c.not_last && t.clients.notLast].filter(Boolean).join(", ")],
  [t.object.f.renovation, or(t, words(t, "renovation", c.renovation))],
  [t.object.f.furniture, or(t, words(t, "furniture", c.furniture))],
];
