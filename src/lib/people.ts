import "server-only";
import type { Deal, Status } from "./object";
import { objectsById, ROW, type ObjectRow, type Person } from "./objects";
import { CLIENT_STATUSES, type Client, type ClientStatus, type Contact } from "./person";
import { supabaseUser } from "./supabase";

// Таблицы хозяев и клиентов закрыты: функции базы отдают только тех, кого сотруднику видно.

const AGENT = "agent:profiles(id, full_name, phone, status)";
/** is_shared: запись уволенного агента, открытая всем. */
export type Owner = Contact & { agent: Person; is_shared: boolean };
export type OwnerRow = Owner & { sale: number; rent: number; all: number };
export type ClientRow = Client & { agent: Person; fits: number };

const fail = (what: string, error: { code: string } | null) => { if (error) throw new Error(`${what}: ${error.code}`); };
const isId = (id: string) => /^\d{1,15}$/.test(id);

export async function listOwners(q: string, limit: number): Promise<{ rows: OwnerRow[]; total: number }> {
  const db = await supabaseUser();
  const { data, error, count } = await db.rpc("search_owners", { p_query: q }, { count: "exact" })
    .select(`*, ${AGENT}`).order("updated_at", { ascending: false }).order("id", { ascending: false }).limit(limit);
  fail("Хозяева", error);
  const owners = data as unknown as Owner[];
  const links = await db.rpc("owner_objects", { p_owners: owners.map((o) => o.id) });
  fail("Объекты хозяев", links.error);
  const objects = links.data as { owner_id: number; deal: Deal; status: Status }[];
  const tally = (id: number, deal?: Deal) => objects.filter((x) => x.owner_id === id && (!deal || (x.deal === deal && x.status === "active"))).length;
  return { rows: owners.map((o) => ({ ...o, sale: tally(o.id, "sale"), rent: tally(o.id, "rent"), all: tally(o.id) })), total: count ?? 0 };
}

/** Хозяева агента для подсказки в форме объекта. */
export async function ownersOf(agent: string): Promise<Contact[]> {
  const { data, error } = await (await supabaseUser()).rpc("search_owners", {}).select("*").eq("agent_id", agent).order("updated_at", { ascending: false }).limit(300);
  fail("Хозяева", error);
  return data as Contact[];
}

export async function getOwner(id: string): Promise<Owner | null> {
  if (!isId(id)) return null;
  const { data, error } = await (await supabaseUser()).rpc("search_owners", {}).select(`*, ${AGENT}`).eq("id", id).maybeSingle();
  fail("Хозяин", error);
  return data as unknown as Owner | null;
}

export async function ownerObjects(id: number): Promise<ObjectRow[]> {
  const { data, error } = await (await supabaseUser()).rpc("owner_objects", { p_owners: [id] });
  fail("Объекты хозяина", error);
  return objectsById((data as { object_id: number }[]).map((x) => x.object_id));
}

export async function listClients(q: string, status: ClientStatus, limit: number): Promise<{ rows: ClientRow[]; counts: Record<ClientStatus, number> }> {
  const db = await supabaseUser();
  const [list, ...counts] = await Promise.all([
    db.rpc("search_clients", { p_query: q }).select(`*, ${AGENT}`).eq("status", status).order("updated_at", { ascending: false }).order("id", { ascending: false }).limit(limit),
    ...CLIENT_STATUSES.map((s) => db.rpc("search_clients", { p_query: q }, { count: "exact" }).select("id").eq("status", s).limit(1)),
  ]);
  for (const { error } of [list, ...counts]) fail("Клиенты", error);
  const clients = list.data as unknown as (Client & { agent: Person })[];
  // База считает подбор не больше чем для ста клиентов за раз.
  const pages = Array.from({ length: Math.ceil(clients.length / 100) }, (_, i) => clients.slice(i * 100, i * 100 + 100).map((c) => c.id));
  const fits = (await Promise.all(pages.map(async (ids) => {
    const { data, error } = await db.rpc("client_counts", { p_clients: ids });
    fail("Подбор", error);
    return data as { client_id: number; objects: number }[];
  }))).flat();
  return {
    rows: clients.map((c) => ({ ...c, fits: fits.find((x) => x.client_id === c.id)?.objects ?? 0 })),
    counts: Object.fromEntries(CLIENT_STATUSES.map((s, i) => [s, counts[i]?.count ?? 0])) as Record<ClientStatus, number>,
  };
}

export async function getClient(id: string): Promise<(Client & { agent: Person; is_shared: boolean }) | null> {
  if (!isId(id)) return null;
  const { data, error } = await (await supabaseUser()).rpc("search_clients", {}).select(`*, ${AGENT}`).eq("id", id).maybeSingle();
  fail("Клиент", error);
  return data as unknown as (Client & { agent: Person; is_shared: boolean }) | null;
}

/** Подходящие активные объекты, свои и чужие, сначала новые. */
export async function clientObjects(id: number, limit: number): Promise<{ rows: ObjectRow[]; total: number }> {
  const { data, error, count } = await (await supabaseUser()).rpc("client_objects", { p_client: id }, { count: "exact" })
    .select(ROW).order("created_at", { ascending: false }).order("id", { ascending: false }).limit(limit)
    .order("position", { referencedTable: "photos" }).limit(1, { referencedTable: "photos" });
  fail("Подбор", error);
  return { rows: data as unknown as ObjectRow[], total: count ?? 0 };
}

export type Match = { phone: string; owners: { owner_id: number; first_name: string | null; last_name: string | null; agent_id: string; agent_name: string; objects: number; status: Person["status"] }[] };

/** Один телефон у хозяев разных агентов, только для администратора. */
export async function ownerMatches(): Promise<Match[]> {
  const db = await supabaseUser();
  const [{ data, error }, gone] = await Promise.all([db.rpc("owner_matches"), db.from("profiles").select("id").eq("status", "dismissed")]);
  fail("Совпадения", error);
  fail("Уволенные", gone.error);
  const byPhone = Map.groupBy(data as (Match["owners"][number] & { phone: string })[], (row) => row.phone);
  return [...byPhone].map(([phone, owners]) => ({ phone, owners: owners.map((o) => ({ ...o, status: gone.data?.some((p) => p.id === o.agent_id) ? "dismissed" : "active" })) }));
}
