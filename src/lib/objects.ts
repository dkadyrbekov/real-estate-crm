import "server-only";
import { isAdmin, type Me } from "./access";
import { PERIODS, type Filters, type Sort } from "./filters";
import type { Deal, Status } from "./object";
import type { PhotoRef } from "./photo-url";
import { supabaseUser } from "./supabase";

export type Person = { id: string; full_name: string; phone: string };
export type ObjectRow = {
  id: number; agent_id: string; deal: Deal; status: Status; is_shared: boolean;
  district: string; complex: string | null; street: string | null; landmark: string | null;
  rooms: number; floor: number | null; floors: number | null; area: number | null; price: number;
  created_at: string; updated_at: string; agent: Person; photos: PhotoRef[];
};
export type ObjectFull = ObjectRow & {
  kitchen_area: number | null; year: number | null; ceiling: number | null; housing_class: string | null; building: string | null;
  renovation: string | null; furniture: string | null; bathroom: string | null; lift: boolean | null; exchange: boolean | null;
  features: string[]; appliances: string[]; tenants: string[]; utilities: string | null; available_from: string | null;
  deposit: number | null; description: string | null;
};
export type Closed = {
  object_id: number; house: string | null; entrance: string | null; flat: string | null; final_price: number | null; note: string | null;
  owner_id: number | null; owner_first_name: string | null; owner_last_name: string | null; owner_phone: string | null; owner_phone2: string | null;
};
export const SCOPES = ["all", "mine", "shared"] as const;
export type Scope = (typeof SCOPES)[number];

/** То же правило, что private.can_edit_object в базе: здесь только чтобы не показывать лишние кнопки. */
export const canEdit = (me: Me, o: Pick<ObjectRow, "agent_id" | "is_shared">) => isAdmin(me) || o.agent_id === me.id || o.is_shared;

const WITH = "agent:profiles!objects_agent_id_fkey(id, full_name, phone), photos:object_photos(id, width, height)";
export const ROW = `id, agent_id, deal, status, is_shared, district, complex, street, landmark, rooms, floor, floors, area, price, created_at, updated_at, ${WITH}`;

const SORT = {
  new: ["created_at", false], cheap: ["price", true], dear: ["price", false], big: ["area", false],
} as const satisfies Record<Sort, readonly [string, boolean]>;

export async function listObjects(me: Me, f: Filters, scope: Scope, limit: number) {
  const db = await supabaseUser();
  const pick = (which: Scope, columns: string) => {
    // Поиск идёт функцией: по дому, квартире и телефону хозяина она находит только то, что сотруднику можно видеть.
    let query = f.q
      ? db.rpc("search_objects", { p_query: f.q }, { count: "exact" }).select(columns)
      : db.from("objects").select(columns, { count: "exact" });
    query = query.eq("deal", f.deal);
    query = f.status ? query.eq("status", f.status) : query.neq("status", "archived");
    if (which === "mine") query = query.eq("agent_id", me.id);
    if (which === "shared") query = query.eq("is_shared", true);
    if (f.district.length) query = query.in("district", f.district);
    if (f.rooms.length) query = query.or(`rooms.in.(${f.rooms.join()})${f.rooms.includes("4") ? ",rooms.gte.4" : ""}`);
    if (f.features.length) query = query.contains("features", f.features);
    for (const [key, value] of Object.entries(f.min)) query = query.gte(key, value);
    for (const [key, value] of Object.entries(f.max)) query = query.lte(key, value);
    for (const [key, value] of Object.entries(f.select)) query = query.eq(key, value);
    if (f.not_first) query = query.gt("floor", 1);
    if (f.not_last) query = query.eq("last_floor", false);
    if (f.complex) query = query.ilike("complex", `%${f.complex.replace(/[\\%_*]/g, "\\$&")}%`);
    if (f.agent) query = query.eq("agent_id", f.agent);
    if (f.period) query = query.gte("created_at", new Date(Date.now() - PERIODS[f.period] * 86_400_000).toISOString());
    return query;
  };
  const [column, ascending] = SORT[f.sort];
  const [list, ...counts] = await Promise.all([
    pick(scope, ROW)
      .order(column, { ascending, nullsFirst: false }).order("id", { ascending: false }).limit(limit)
      .order("position", { referencedTable: "photos" }).limit(1, { referencedTable: "photos" }),
    ...SCOPES.map((which) => pick(which, "id").limit(1)),
  ]);
  for (const { error } of [list, ...counts]) if (error) throw new Error(`Объекты: ${error.code}`);
  return {
    rows: list.data as unknown as ObjectRow[],
    counts: Object.fromEntries(SCOPES.map((which, i) => [which, counts[i]?.count ?? 0])) as Record<Scope, number>,
  };
}

/** Строки списка по номерам, сначала новые. */
export async function objectsById(ids: number[]): Promise<ObjectRow[]> {
  if (!ids.length) return [];
  const { data, error } = await (await supabaseUser()).from("objects").select(ROW).in("id", ids).order("created_at", { ascending: false })
    .order("position", { referencedTable: "photos" }).limit(1, { referencedTable: "photos" });
  if (error) throw new Error(`Объекты: ${error.code}`);
  return data as unknown as ObjectRow[];
}

/** Агенты для фильтра. */
export async function listAgents(): Promise<{ id: string; full_name: string }[]> {
  const { data, error } = await (await supabaseUser()).from("profiles").select("id, full_name").order("full_name");
  if (error) throw new Error(`Агенты: ${error.code}`);
  return data;
}

/** Объект и, если его можно править, закрытые данные. null: нет такого. */
export async function getObject(id: string): Promise<{ object: ObjectFull; closed: Closed | null } | null> {
  if (!/^\d{1,15}$/.test(id)) return null;
  const db = await supabaseUser();
  const [open, closed] = await Promise.all([
    db.from("objects").select(`*, ${WITH}`).eq("id", id).order("position", { referencedTable: "photos" }).maybeSingle(),
    db.rpc("object_closed", { p_ids: [Number(id)] }),
  ]);
  if (open.error || closed.error) throw new Error(`Объект: ${(open.error ?? closed.error)!.code}`);
  return open.data && { object: open.data as unknown as ObjectFull, closed: (closed.data as Closed[])[0] ?? null };
}
