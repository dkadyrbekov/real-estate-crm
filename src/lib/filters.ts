import { clean } from "./person";
import { CHOICES, LISTS, STATUSES, type Deal, type Status } from "./object";

// Фильтры каталога живут в адресе страницы: на них можно вернуться и ими можно поделиться.

export type Query = Record<string, string | string[] | undefined>;
export const RANGES = ["price", "area", "floor", "year"] as const;
export const SORTS = ["new", "cheap", "dear", "big"] as const;
export const PERIODS = { week: 7, month: 30, quarter: 90 } as const;
export const ROOMS = ["1", "2", "3", "4"] as const;
export const SELECTS = ["housing_class", "building", "renovation", "furniture"] as const;
// Границы колонок: число за ними база не примет, поэтому прижимаем к краю.
const LIMITS: Record<Range, number> = { price: 1e11, area: 10_000, floor: 200, year: 2100 };
export type Range = (typeof RANGES)[number];
export type Select = (typeof SELECTS)[number];
export type Sort = (typeof SORTS)[number];
export type Period = keyof typeof PERIODS;

export type Filters = {
  deal: Deal; q: string; sort: Sort;
  district: string[]; rooms: string[]; features: string[];
  min: Partial<Record<Range, number>>; max: Partial<Record<Range, number>>;
  not_first: boolean; not_last: boolean; complex: string;
  select: Partial<Record<Select, string>>;
  status?: Status; agent?: string; period?: Period;
};

const one = (value: string | string[] | undefined) => clean(Array.isArray(value) ? value[0] : value);
const many = (value: string | string[] | undefined, allowed: readonly string[]) => {
  const given = [value ?? []].flat();
  return allowed.filter((x) => given.includes(x));
};
const pick = <T extends string>(value: string, allowed: readonly T[]) => allowed.find((x) => x === value);
const SALE_ONLY: readonly Select[] = ["housing_class", "building"];

export function parseFilters(query: Query): Filters {
  const deal: Deal = one(query.deal) === "rent" ? "rent" : "sale";
  const range = (end: "min" | "max") =>
    Object.fromEntries(RANGES.flatMap((key) => {
      const raw = one(query[`${key}_${end}`]).replace(/[\s₸]/g, "").replace(",", ".");
      const value = Number(raw);
      if (!raw || !Number.isFinite(value) || value < 0) return [];
      // «28,5» в цене продажи это миллионы.
      const exact = key === "price" && deal === "sale" && value < 1000 ? value * 1e6 : value;
      return [[key, Math.min(key === "area" ? exact : Math.round(exact), LIMITS[key])]];
    }));
  return {
    deal, q: one(query.q).slice(0, 100), sort: pick(one(query.sort), SORTS) ?? "new",
    district: many(query.district, CHOICES.district), rooms: many(query.rooms, ROOMS),
    features: deal === "sale" ? many(query.features, LISTS.features) : [],
    min: range("min"), max: range("max"),
    not_first: one(query.not_first) === "1", not_last: one(query.not_last) === "1", complex: one(query.complex).slice(0, 100),
    select: Object.fromEntries(SELECTS.flatMap((key) => {
      const value = pick<string>(one(query[key]), CHOICES[key]);
      return value && (deal === "sale" || !SALE_ONLY.includes(key)) ? [[key, value]] : [];
    })),
    status: pick(one(query.status), STATUSES), period: pick(one(query.period), Object.keys(PERIODS) as Period[]),
    agent: /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(one(query.agent)) ? one(query.agent) : undefined,
  };
}

/** Обратно в адрес, без пустого и без того, что и так по умолчанию. */
export function toQuery(f: Filters): Record<string, string | string[]> {
  const out: Record<string, string | string[]> = { deal: f.deal };
  if (f.q) out.q = f.q;
  if (f.sort !== "new") out.sort = f.sort;
  for (const key of ["district", "rooms", "features"] as const) if (f[key].length) out[key] = f[key];
  for (const end of ["min", "max"] as const) for (const [key, value] of Object.entries(f[end])) out[`${key}_${end}`] = String(value);
  if (f.not_first) out.not_first = "1";
  if (f.not_last) out.not_last = "1";
  if (f.complex) out.complex = f.complex;
  return Object.assign(out, f.select, f.status && { status: f.status }, f.agent && { agent: f.agent }, f.period && { period: f.period });
}

/** Сколько условий выбрано под кнопкой «Фильтры»: диапазон «от и до» это одно. */
export function countFilters(f: Filters): number {
  const ranges = RANGES.filter((key) => f.min[key] !== undefined || f.max[key] !== undefined).length;
  const rest = [f.district.length, f.rooms.length, f.features.length, f.not_first, f.not_last, f.complex, f.status, f.agent, f.period];
  return ranges + rest.filter(Boolean).length + Object.keys(f.select).length;
}

/** Поля формы → адрес, с той же проверкой, что и при открытии страницы. */
export function readForm(data: FormData): ReturnType<typeof toQuery> {
  const names = [...new Set(data.keys())];
  return toQuery(parseFilters(Object.fromEntries(names.map((key) => [key, data.getAll(key).filter((v) => typeof v === "string" && v.trim() !== "") as string[]]))));
}
export const toUrl = (query: Record<string, string | string[]>) =>
  new URLSearchParams(Object.entries(query).flatMap(([key, value]) => [value].flat().map((v) => [key, v]))).toString();

/** Всё сброшено, остаются сделка, поиск и порядок. */
export const noFilters = ({ deal, q, sort }: Filters): Filters => ({
  deal, q, sort, district: [], rooms: [], features: [], min: {}, max: {}, not_first: false, not_last: false, complex: "", select: {},
});

type Chain = Record<"eq" | "gt" | "gte" | "lte" | "in" | "contains" | "ilike", (column: string, value: unknown) => Chain> & { or: (filters: string) => Chain };
/** Условия, общие для CRM и сайта, к запросу PostgREST. */
export function applyFilters<T>(to: T, f: Filters): T {
  let query = (to as Chain).eq("deal", f.deal);
  if (f.district.length) query = query.in("district", f.district);
  if (f.rooms.length) query = query.or(`rooms.in.(${f.rooms.join()})${f.rooms.includes("4") ? ",rooms.gte.4" : ""}`);
  if (f.features.length) query = query.contains("features", f.features);
  for (const [key, value] of Object.entries(f.min)) query = query.gte(key, value);
  for (const [key, value] of Object.entries(f.max)) query = query.lte(key, value);
  for (const [key, value] of Object.entries(f.select)) query = query.eq(key, value);
  if (f.not_first) query = query.gt("floor", 1);
  if (f.not_last) query = query.eq("last_floor", false);
  if (f.complex) query = query.ilike("complex", `%${f.complex.replace(/[\\%_*]/g, "\\$&")}%`);
  return query as T;
}
/** Порядок: колонка и по возрастанию ли. */
export const ORDER = {
  new: ["created_at", false], cheap: ["price", true], dear: ["price", false], big: ["area", false],
} as const satisfies Record<Sort, readonly [string, boolean]>;
