import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, describe, expect, it } from "vitest";
import { cleanUp, enter, guest, randomPhone, signIn, staff } from "./helpers";

afterEach(cleanUp);

const FORBIDDEN = "42501";
const user = async (role: "admin" | "agent") => {
  const person = await staff(role);
  return { ...person, db: (await enter(person, "ноутбук")).client };
};
type Data = Record<string, unknown>;
async function call<T>(db: SupabaseClient, name: string, args: Data): Promise<T> {
  const { data, error } = await db.rpc(name, args);
  if (error) throw error;
  return data as T;
}
const refused = async (db: SupabaseClient, name: string, args: Data) => (await db.rpc(name, args)).error?.code;
const object = (db: SupabaseClient, extra: Data = {}) =>
  call<number>(db, "save_object", { p_id: null, p_data: { deal: "sale", district: "karatau", rooms: 2, price: 20_000_000, ...extra } });
const owners = async (db: SupabaseClient, q = "") => (await call<{ id: number }[]>(db, "search_owners", { p_query: q })).map((o) => o.id);
const clients = async (db: SupabaseClient, q = "") => (await call<{ id: number }[]>(db, "search_clients", { p_query: q })).map((c) => c.id);

describe("хозяева", () => {
  it("видят внёсший и администратор, чужой агент не видит и не меняет", async () => {
    const [mine, other, admin] = [await user("agent"), await user("agent"), await user("admin")];
    const phone = randomPhone();
    const data = { phone, first_name: "Марат", last_name: "Сейтов", note: "звонить вечером" };
    const id = await call<number>(mine.db, "save_owner", { p_id: null, p_data: data });
    const national = `8 ${phone.slice(2, 5)} ${phone.slice(5, 8)}-${phone.slice(8)}`;
    for (const q of [phone, national, phone.slice(-4), "сейтов МАРАТ", "вечером"]) {
      expect(await owners(mine.db, q), q).toContain(id);
      expect(await owners(admin.db, q), q).toContain(id);
      expect(await owners(other.db, q), q).toEqual([]);
    }
    expect(await owners(mine.db, "марат петров")).toEqual([]);
    expect(await refused(other.db, "save_owner", { p_id: id, p_data: data })).toBe(FORBIDDEN);
    expect((await mine.db.rpc("save_owner", { p_id: null, p_data: data })).error?.message).toBe("owner_exists");
    await call(admin.db, "save_owner", { p_id: id, p_data: { ...data, note: null } });
    expect(await owners(mine.db, "вечером")).toEqual([]);
  });

  it("общедоступный объект открывает хозяина, но не остальные его объекты", async () => {
    const [mine, other, admin] = [await user("agent"), await user("agent"), await user("admin")];
    const phone = randomPhone();
    const [open, closed] = [await object(mine.db, { owner_phone: phone }), await object(mine.db, { owner_phone: phone })];
    const [owner] = await owners(mine.db);
    const objects = async (db: SupabaseClient) => (await call<{ object_id: number }[]>(db, "owner_objects", { p_owners: [owner] })).map((o) => o.object_id).sort();
    expect(await objects(mine.db)).toEqual([open, closed]);
    expect(await objects(other.db)).toEqual([]);
    await call(admin.db, "set_object_shared", { p_id: open, p_shared: true });
    expect(await owners(other.db)).toEqual([owner]);
    expect(await objects(other.db)).toEqual([open]);
  });

  it("совпадения видит только администратор, агент узнаёт только имя коллеги", async () => {
    const [a, b, admin] = [await user("agent"), await user("agent"), await user("admin")];
    const [phone, alone] = [randomPhone(), randomPhone()];
    await object(a.db, { owner_phone: phone, owner_first_name: "Марат" });
    // У второго агента тот же номер записан вторым.
    await call(b.db, "save_owner", { p_id: null, p_data: { phone: alone, phone2: phone, first_name: "Марат С." } });
    const rows = (await call<{ phone: string; agent_id: string; objects: number }[]>(admin.db, "owner_matches", {})).filter((r) => [phone, alone].includes(r.phone));
    expect(rows.map((r) => [r.phone, r.agent_id, r.objects])).toEqual([[phone, a.id, 1], [phone, b.id, 0]]);
    expect(await refused(a.db, "owner_matches", {})).toBe(FORBIDDEN);
    expect(await call(a.db, "find_owner", { p_phone: phone })).toMatchObject([{ agent_id: a.id, visible: true, first_name: "Марат" }, { agent_id: b.id, visible: false, first_name: null }]);
  });
});

describe("клиенты", () => {
  const buyer = (extra: Data = {}) => ({ phone: randomPhone(), first_name: "Мадина", deal: "sale", note: "ипотека одобрена", ...extra });

  it("видят и правят внёсший и администратор", async () => {
    const [mine, other, admin] = [await user("agent"), await user("agent"), await user("admin")];
    const data = buyer();
    const id = await call<number>(mine.db, "save_client", { p_id: null, p_data: { ...data, agent_id: other.id, status: "found" } });
    expect(await call(mine.db, "search_clients", { p_query: "ипотека" })).toMatchObject([{ id, agent_id: mine.id, status: "looking" }]);
    expect(await clients(admin.db, data.phone)).toEqual([id]);
    expect(await clients(other.db)).toEqual([]);
    expect(await call(other.db, "client_counts", { p_clients: [id] })).toEqual([]);
    expect(await refused(other.db, "save_client", { p_id: id, p_data: data })).toBe(FORBIDDEN);
    expect(await refused(other.db, "set_client_status", { p_id: id, p_status: "found" })).toBe(FORBIDDEN);
    expect(await refused(other.db, "client_objects", { p_client: id })).toBe(FORBIDDEN);
    await call(admin.db, "set_client_status", { p_id: id, p_status: "paused" });
    expect(await call(mine.db, "search_clients", {})).toMatchObject([{ status: "paused" }]);
  });

  it("подбор: чужие активные объекты по всем условиям, незаполненное не отсеивает", async () => {
    const [mine, other] = [await user("agent"), await user("agent")];
    const wish = buyer({ districts: ["turan", "abay"], rooms: [2, 4], price_max: 30_000_001, area_min: 45, not_first: true, not_last: true, renovation: ["fresh"], furniture: ["full", "partial"] });
    const id = await call<number>(mine.db, "save_client", { p_id: null, p_data: wish });
    const good = { district: "turan", rooms: 2, price: 30_000_001, area: 45, floor: 2, floors: 5, renovation: "fresh", furniture: "partial" };
    const fits = [await object(mine.db, good), await object(other.db, { ...good, rooms: 6 }), await object(other.db, { district: "abay", rooms: 2, price: 10_000_000 })];
    const wrong: Data[] = [{ district: "karatau" }, { rooms: 3 }, { price: 30_000_002 }, { area: 44 }, { floor: 1 }, { floor: 5 }, { renovation: "rough" }, { furniture: "none" }, { deal: "rent" }];
    for (const extra of wrong) await object(other.db, { ...good, ...extra });
    const sold = await object(other.db, good);
    await call(other.db, "set_object_status", { p_id: sold, p_status: "closed" });
    const ids = [...fits, sold];
    const found = (await call<{ id: number; agent_id: string; price: number }[]>(mine.db, "client_objects", { p_client: id })).filter((o) => [mine.id, other.id].includes(o.agent_id));
    expect(found.map((o) => o.id).sort()).toEqual(fits.sort());
    expect(ids).toContain(sold);
    const [count] = await call<{ objects: number }[]>(mine.db, "client_counts", { p_clients: [id] });
    expect(count!.objects).toBeGreaterThanOrEqual(3);
  });
});

it("таблицы закрыты, без разрешённого устройства функции не работают", async () => {
  const mine = await user("agent");
  const id = await call<number>(mine.db, "save_client", { p_id: null, p_data: { phone: randomPhone(), deal: "rent" } });
  for (const table of ["clients", "owners"]) {
    expect((await mine.db.from(table).select("id", { count: "planned" })).error?.code).toBe(FORBIDDEN);
    expect((await mine.db.from(table).insert({ agent_id: mine.id, phone: randomPhone() })).error?.code).toBe(FORBIDDEN);
  }
  const outside = (await signIn(mine)).client;
  const calls: [string, Data][] = [["search_owners", {}], ["search_clients", {}], ["owner_objects", { p_owners: [1] }], ["client_counts", { p_clients: [id] }], ["client_objects", { p_client: id }],
    ["save_owner", { p_id: null, p_data: { phone: randomPhone() } }], ["save_client", { p_id: null, p_data: { phone: randomPhone(), deal: "sale" } }],
    ["set_client_status", { p_id: id, p_status: "found" }], ["owner_matches", {}]];
  for (const [name, args] of calls) for (const db of [outside, guest()]) expect(await refused(db, name, args), name).toBe(FORBIDDEN);
});
