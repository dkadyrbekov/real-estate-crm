import { CHOICES, groups, type Deal } from "./object";
import { formatPhone, parsePhone } from "./phone";

// Хозяева и клиенты: общее для форм, сервера и списков.

export type Contact = { id: number; agent_id: string; first_name: string | null; last_name: string | null; phone: string; phone2: string | null; note: string | null; created_at: string; updated_at: string };
export const CLIENT_STATUSES = ["looking", "found", "paused"] as const;
export type ClientStatus = (typeof CLIENT_STATUSES)[number];
export type Client = Contact & {
  status: ClientStatus; deal: Deal; districts: string[]; rooms: number[]; price_max: number | null; area_min: number | null;
  not_first: boolean; not_last: boolean; renovation: string[]; furniture: string[];
};
export type PersonError = "phone" | "phone2" | "name" | "note" | "price" | "area";
type Parsed = { data: Record<string, unknown>; error?: PersonError };

export const fullName = (p: { first_name: string | null; last_name: string | null }) => [p.first_name, p.last_name].filter(Boolean).join(" ");

const text = (form: FormData, key: string) => clean(form.get(key)) || null;
/** Строка из адреса или формы. Нулевой байт база не принимает. */
export const clean = (value: unknown) => (typeof value === "string" ? value.replaceAll("\0", "").trim() : "");
/** «35 000 000 ₸», «35.000.000», «35 млн», «45,5». Пусто: null, не число: NaN. */
export function readNumber(raw: string | null): number | null {
  if (raw === null) return null;
  const [, digits, million] = /^([\d\s.,]+?)\s*(млн\.?)?\s*(?:₸|тг\.?|тенге|теңге)?$/i.exec(raw.trim()) ?? [];
  if (!digits) return NaN;
  const plain = digits.replace(/\s/g, "");
  return Number(/^\d{1,3}([.,]\d{3})+$/.test(plain) ? plain.replace(/[.,]/g, "") : plain.replace(",", ".")) * (million ? 1e6 : 1);
}

/** Заметка хозяина длиннее клиентской: при передаче записей заметки складываются. */
export const NOTE_LIMIT = { owner: 10_000, client: 2000 };

export function parseContact(form: FormData, limit = NOTE_LIMIT.owner): Parsed {
  const [first_name, last_name, note, second] = [text(form, "first_name"), text(form, "last_name"), text(form, "note"), text(form, "phone2")];
  const [phone, phone2] = [parsePhone(text(form, "phone") ?? ""), second && parsePhone(second)];
  const data = { first_name, last_name, phone, phone2, note };
  if (!phone) return { data, error: "phone" };
  if (second && !phone2) return { data, error: "phone2" };
  if ([first_name, last_name].some((name) => name && name.length > 60)) return { data, error: "name" };
  return note && note.length > limit ? { data, error: "note" } : { data };
}

export function parseClient(form: FormData): Parsed {
  const contact = parseContact(form, NOTE_LIMIT.client);
  const list = (key: string, allowed: readonly string[]) => allowed.filter((x) => form.getAll(key).includes(x));
  const deal: Deal = form.get("deal") === "rent" ? "rent" : "sale";
  const typed = readNumber(text(form, "price_max"));
  // «35» в бюджете покупки это миллионы, как и в фильтрах каталога.
  const price_max = typed === null ? null : Math.round(deal === "sale" && typed < 1000 ? typed * 1e6 : typed);
  const area_min = readNumber(text(form, "area_min"));
  const data = {
    ...contact.data, deal, price_max, area_min: area_min && Math.round(area_min * 10) / 10,
    districts: list("districts", CHOICES.district), rooms: list("rooms", ["1", "2", "3", "4"]).map(Number),
    not_first: form.has("not_first"), not_last: form.has("not_last"),
    renovation: list("renovation", CHOICES.renovation), furniture: list("furniture", CHOICES.furniture),
  };
  if (contact.error) return { data, error: contact.error };
  if (price_max !== null && !(price_max >= (deal === "sale" ? 1e6 : 1000) && price_max <= 1e11)) return { data, error: "price" };
  if (area_min !== null && !(area_min >= 5 && area_min <= 5000)) return { data, error: "area" };
  return { data };
}

export type OwnerValues = Record<"owner_phone" | "owner_phone2" | "owner_first_name" | "owner_last_name", string>;
/** Хозяин в полях формы объекта. */
export const ownerValues = (o: Contact): OwnerValues => ({
  owner_phone: formatPhone(o.phone), owner_phone2: o.phone2 ? formatPhone(o.phone2) : "", owner_first_name: o.first_name ?? "", owner_last_name: o.last_name ?? "",
});
export const priceText = (n: number | null) => (n === null ? "" : groups(n));
/** Черновик устаревает, когда изменили объект или его хозяина. */
export const draftVersion = (o: OwnerValues, updated = "") => [updated, o.owner_phone, o.owner_phone2, o.owner_first_name, o.owner_last_name].join("|");
