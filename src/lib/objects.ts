import "server-only";
import { isAdmin, type Me } from "./access";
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
export const SCOPES = ["all", "mine", "shared", "archive"] as const;
export type Scope = (typeof SCOPES)[number];

/** То же правило, что private.can_edit_object в базе: здесь только чтобы не показывать лишние кнопки. */
export const canEdit = (me: Me, o: Pick<ObjectRow, "agent_id" | "is_shared">) => isAdmin(me) || o.agent_id === me.id || o.is_shared;

const WITH = "agent:profiles!objects_agent_id_fkey(id, full_name, phone), photos:object_photos(id, width, height)";
const ROW = `id, agent_id, deal, status, is_shared, district, complex, street, landmark, rooms, floor, floors, area, price, created_at, updated_at, ${WITH}`;

export async function listObjects(me: Me, deal: Deal, scope: Scope, limit: number) {
  const db = await supabaseUser();
  const pick = (which: Scope, head: boolean) => {
    let query = db.from("objects").select(head ? "id" : ROW, { count: "exact", head }).eq("deal", deal);
    query = which === "archive" ? query.eq("status", "archived") : query.neq("status", "archived");
    if (which === "mine") query = query.eq("agent_id", me.id);
    if (which === "shared") query = query.eq("is_shared", true);
    return query;
  };
  const [list, ...counts] = await Promise.all([
    pick(scope, false)
      .order("updated_at", { ascending: false }).order("id", { ascending: false }).limit(limit)
      .order("position", { referencedTable: "photos" }).limit(1, { referencedTable: "photos" }),
    ...SCOPES.map((which) => pick(which, true)),
  ]);
  for (const { error } of [list, ...counts]) if (error) throw new Error(`Объекты: ${error.code}`);
  return {
    rows: list.data as unknown as ObjectRow[],
    counts: Object.fromEntries(SCOPES.map((which, i) => [which, counts[i]?.count ?? 0])) as Record<Scope, number>,
  };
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
