import { formatPhone, parsePhone } from "./phone";

// Поля объекта: общее для формы, сервера и карточки. Списки и границы те же, что в базе.

export const DEALS = ["sale", "rent"] as const;
export const STATUSES = ["active", "closed", "inactive", "archived"] as const;
export type Deal = (typeof DEALS)[number];
export type Status = (typeof STATUSES)[number];

export const CHOICES = {
  district: ["abay", "alfarabi", "enbekshi", "karatau", "turan"],
  housing_class: ["premium", "business_plus", "business", "comfort", "economy", "s77", "s101", "s103", "s105", "s121", "obkom", "dorm", "small_family", "ex_dorm", "other"],
  building: ["brick", "panel", "monolith", "other"],
  renovation: ["fresh", "medium", "needs", "rough", "open_plan", "other"],
  furniture: ["full", "partial", "none"],
  bathroom: ["separate", "combined", "two"],
  utilities: ["included", "separate"],
  lift: ["yes", "no"],
  exchange: ["yes", "no"],
} as const;
export const LISTS = {
  features: ["balcony", "loggia", "parking", "corner", "isolated_rooms", "kitchen_studio", "terrace", "business_use", "pledged"],
  appliances: ["fridge", "washer", "conditioner", "tv", "internet"],
  tenants: ["children", "pets"],
} as const;

const NUMBERS = {
  rooms: [1, 20, 0], floor: [-2, 100, 0], floors: [1, 100, 0], area: [5, 5000, 1], kitchen_area: [1, 500, 1],
  year: [1900, 2100, 0], ceiling: [2, 9, 2], price: [1000, 1e11, 0], deposit: [0, 1e11, 0], final_price: [1000, 1e11, 0],
} as const;
const TEXTS = {
  complex: 100, street: 150, landmark: 200, description: 5000, house: 20, entrance: 20, flat: 20, note: 5000,
  owner_first_name: 60, owner_last_name: 60,
} as const;
const ONLY: Record<Deal, readonly string[]> = {
  sale: ["ceiling", "housing_class", "building", "exchange", "features", "final_price"],
  rent: ["deposit", "utilities", "available_from", "appliances", "tenants"],
};
export const REQUIRED = ["district", "rooms", "price", "owner_phone"] as const;

export type ChoiceField = keyof typeof CHOICES;
export type ListField = keyof typeof LISTS;
export type TextField = ChoiceField | keyof typeof NUMBERS | keyof typeof TEXTS | "available_from" | "owner_phone" | "owner_phone2";
export type Field = TextField | ListField;
export type Values = { deal: Deal } & Record<TextField, string> & Record<ListField, string[]>;
export type FieldError = "required" | "number" | "floor" | "phone" | "long" | "choice";
export type FieldErrors = Partial<Record<Field, FieldError>>;

export const TEXT_FIELDS = [
  ...Object.keys(CHOICES), ...Object.keys(NUMBERS), ...Object.keys(TEXTS), "available_from", "owner_phone", "owner_phone2",
] as TextField[];
export const LIST_FIELDS = Object.keys(LISTS) as ListField[];

export const emptyValues = (deal: Deal): Values => ({
  deal,
  ...(Object.fromEntries(TEXT_FIELDS.map((k) => [k, ""])) as Record<TextField, string>),
  ...(Object.fromEntries(LIST_FIELDS.map((k) => [k, []])) as unknown as Record<ListField, string[]>),
});

/** «28 500 000 ₸», «57,5» → число. Не число: NaN. */
const number = (raw: string) => (/^-?[\d\s]+([.,]\d+)?\s*₸?$/.test(raw.trim()) ? Number(raw.replace(/[\s₸]/g, "").replace(",", ".")) : NaN);

/** Проверяет форму и готовит данные для save_object. Поля другого вида сделки отбрасываются. */
export function parseObject(values: Values): { data: Record<string, unknown>; errors: FieldErrors } {
  const deal: Deal = values.deal === "rent" ? "rent" : "sale";
  const foreign = ONLY[deal === "sale" ? "rent" : "sale"];
  const data: Record<string, unknown> = { deal };
  const errors: FieldErrors = {};
  const text = (key: TextField) => String(values[key] ?? "").trim();

  for (const key of TEXT_FIELDS) {
    if (foreign.includes(key)) continue;
    const raw = text(key);
    if (!raw) {
      if ((REQUIRED as readonly string[]).includes(key)) errors[key] = "required";
      data[key] = null;
    } else if (key === "lift" || key === "exchange") {
      data[key] = raw === "yes";
    } else if (key in CHOICES) {
      if (!(CHOICES[key as ChoiceField] as readonly string[]).includes(raw)) errors[key] = "choice";
      data[key] = raw;
    } else if (key in NUMBERS) {
      const [min, max, digits] = NUMBERS[key as keyof typeof NUMBERS];
      const value = number(raw);
      if (!(value >= min && value <= max) || Number(value.toFixed(digits)) !== value) errors[key] = "number";
      data[key] = value;
    } else if (key === "owner_phone" || key === "owner_phone2") {
      data[key] = parsePhone(raw);
      if (!data[key]) errors[key] = "phone";
    } else if (key === "available_from") {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(raw) || Number.isNaN(Date.parse(raw))) errors[key] = "choice";
      data[key] = raw;
    } else {
      if (raw.length > TEXTS[key as keyof typeof TEXTS]) errors[key] = "long";
      data[key] = raw;
    }
  }
  for (const key of LIST_FIELDS) {
    if (foreign.includes(key)) continue;
    const allowed = LISTS[key] as readonly string[];
    data[key] = (Array.isArray(values[key]) ? values[key] : []).filter((x) => allowed.includes(x));
  }
  if (!errors.floor && !errors.floors && data.floor !== null && data.floors !== null && Number(data.floor) > Number(data.floors)) errors.floor = "floor";
  return { data, errors };
}

/** Строка из базы → значения формы. */
export function toValues(row: Record<string, unknown>): Values {
  const values = emptyValues(row.deal as Deal);
  for (const key of TEXT_FIELDS) {
    const value = row[key];
    if (value === null || value === undefined) continue;
    if (typeof value === "boolean") values[key] = value ? "yes" : "no";
    else if (key === "price" || key === "final_price" || key === "deposit") values[key] = groups(Number(value));
    else if (key === "owner_phone" || key === "owner_phone2") values[key] = formatPhone(String(value));
    else values[key] = String(value).replace(/^(\d+)\.(\d+)$/, "$1,$2");
  }
  for (const key of LIST_FIELDS) values[key] = (row[key] as string[] | undefined) ?? [];
  return values;
}

/** Похоже на номер дома или телефон там, где это увидят чужие агенты и клиенты. */
export function leaks(text: string, address = false): boolean {
  const digits = /(?:\+?7|8)?[\s(-]*7\d{2}[\s)-]*\d{3}[\s-]*\d{2}[\s-]*\d{2}(?!\d)/;
  const house = /(?<!\p{L})(?:дом|д\.|үй|кв\.|квартира|пәтер|подъезд|кіреберіс)\s*№?\s*\d+(?!\d|\s*(?:м|кв))/iu;
  return digits.test(text) || house.test(text) || (address && /[,\s]\d{1,3}\s?[а-яёa-z]?(?:[/-]\d+)?$/iu.test(text.trim()));
}

export const groups = (n: number) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, "\u00a0");
export const money = (n: number) => `${groups(n)}\u00a0₸`;
export const decimal = (n: number) => String(n).replace(".", ",");
