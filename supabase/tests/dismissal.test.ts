import type { SupabaseClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { cleanUp, enter, guest, randomPhone, server, signIn, staff } from "./helpers";

afterEach(cleanUp);

const FORBIDDEN = "42501";
const user = async (role: "owner" | "admin" | "agent") => {
  const person = await staff(role);
  return { ...person, db: (await enter(person, "ноутбук")).client };
};
type Data = Record<string, unknown>;
async function call<T = unknown>(db: SupabaseClient, name: string, args: Data = {}): Promise<T> {
  const { data, error } = await db.rpc(name, args);
  if (error) throw error;
  return data as T;
}
const refused = async (db: SupabaseClient, name: string, args: Data = {}) => {
  const { error } = await db.rpc(name, args);
  return error?.code === FORBIDDEN ? FORBIDDEN : error?.message;
};
const FLAT = { deal: "sale", district: "karatau", rooms: 2, price: 20_000_000, house: "15А", flat: "7" };
const object = (db: SupabaseClient, extra: Data = {}, id: number | null = null) => call<number>(db, "save_object", { p_id: id, p_data: { ...FLAT, ...extra } });
type OwnerRow = { id: number; agent_id: string; first_name: string | null; phone2: string | null; note: string | null };
const owners = (db: SupabaseClient, phone = "") => call<OwnerRow[]>(db, "search_owners", { p_query: phone });
const clients = async (db: SupabaseClient) => (await call<{ id: number }[]>(db, "search_clients", {})).map((c) => c.id);
const closed = async (db: SupabaseClient, id: number) => (await call<{ house: string; owner_phone: string }[]>(db, "object_closed", { p_ids: [id] }))[0];
const history = async (db: SupabaseClient, id: number) =>
  (await call<{ event: string; data: Data; actor_id: string }[]>(db, "object_history_of", { p_object: id })).reverse();

async function agentWithRecords() {
  const agent = await user("agent");
  const phone = randomPhone();
  const id = await object(agent.db, { owner_phone: phone, owner_first_name: "Марат" });
  const second = await object(agent.db, { owner_phone: phone, owner_first_name: "Марат", deal: "rent", price: 200_000 });
  const client = await call<number>(agent.db, "save_client", { p_id: null, p_data: { phone: randomPhone(), deal: "sale" } });
  return { ...agent, ownerPhone: phone, object: id, second, client };
}

describe("увольнение", () => {
  it("закрывает вход сразу, записи остаются закрытыми, возвращение требует войти заново", async () => {
    const [gone, other, admin] = [await agentWithRecords(), await user("agent"), await user("admin")];
    await call(admin.db, "dismiss_staff", { p_user: gone.id });

    expect(await refused(gone.db, "search_clients")).toBe(FORBIDDEN);
    expect((await gone.db.from("objects").select("id")).data).toEqual([]);
    // Пароль верный, но ни сайт, ни прямой вход в Auth данных не дают.
    const again = await enter(gone, "ноутбук");
    expect(again.result).toBe("closed");
    expect(await refused(again.client, "search_owners")).toBe(FORBIDDEN);

    expect(await closed(other.db, gone.object)).toBeUndefined();
    expect(await clients(other.db)).toEqual([]);
    expect((await closed(admin.db, gone.object))?.owner_phone).toBe(gone.ownerPhone);

    await call(admin.db, "set_records_shared", { p_user: gone.id, p_shared: true });
    await call(admin.db, "restore_staff", { p_user: gone.id });
    // Записи снова только его.
    expect(await clients(other.db)).toEqual([]);
    expect(await owners(other.db)).toEqual([]);
    expect(await closed(other.db, gone.object)).toBeUndefined();
    expect(await refused(gone.db, "search_clients")).toBe(FORBIDDEN);
    const back = await enter(gone, "ноутбук");
    expect(back.result).toBe("ok");
    expect(await clients(back.client)).toEqual([gone.client]);
  });

  it("агент никого не увольняет, администратор не увольняет администратора, владельца не уволить", async () => {
    const [agent, target, admin, admin2] = [await user("agent"), await user("agent"), await user("admin"), await user("admin")];
    const all = { p_user: target.id };
    for (const db of [agent.db, guest(), (await signIn(admin)).client]) {
      for (const [name, args] of [["dismiss_staff", all], ["restore_staff", all], ["staff_records", {}], ["set_records_shared", { ...all, p_shared: true }],
        ["transfer_records", { ...all, p_to: agent.id }], ["set_object_agent", { p_id: 1, p_to: agent.id }], ["delete_object", { p_id: 1 }]] as const) {
        expect(await refused(db, name, args), name).toBe(FORBIDDEN);
      }
    }
    expect(await refused(admin.db, "dismiss_staff", { p_user: admin2.id })).toBe(FORBIDDEN);
    expect(await refused(admin.db, "dismiss_staff", { p_user: admin.id })).toBe(FORBIDDEN);
    const boss = await user("owner");
    expect(await refused(boss.db, "dismiss_staff", { p_user: boss.id })).toBe(FORBIDDEN);
    await call(boss.db, "dismiss_staff", { p_user: admin2.id });
    expect(await refused(admin.db, "restore_staff", { p_user: admin2.id })).toBe(FORBIDDEN);
    expect(await refused(admin2.db, "staff_records")).toBe(FORBIDDEN);
  });

  it("открывает все записи всем и закрывает обратно", async () => {
    const [gone, other, admin] = [await agentWithRecords(), await user("agent"), await user("admin")];
    const share = (p_shared: boolean) => ({ p_user: gone.id, p_shared });
    expect(await refused(admin.db, "set_records_shared", share(true))).toBe("not_dismissed");
    await call(admin.db, "dismiss_staff", { p_user: gone.id });
    const mine = async () => (await call<Data[]>(admin.db, "staff_records")).find((r) => r.agent_id === gone.id);
    expect(await mine()).toMatchObject({ objects: 2, owners: 1, clients: 1, closed: 4 });

    await call(admin.db, "set_records_shared", share(true));
    expect(await mine()).toMatchObject({ closed: 0 });
    expect((await closed(other.db, gone.object))?.house).toBe("15А");
    expect(await owners(other.db, gone.ownerPhone)).toHaveLength(1);
    expect(await clients(other.db)).toEqual([gone.client]);
    expect(await call<Data[]>(other.db, "client_counts", { p_clients: [gone.client] })).toHaveLength(1);
    await call(other.db, "save_client", { p_id: gone.client, p_data: { phone: randomPhone(), deal: "rent" } });

    // Один объект закрыли: хозяин ещё виден по второму, а когда закрыли оба, не виден.
    await call(admin.db, "set_object_shared", { p_id: gone.object, p_shared: false });
    expect(await closed(other.db, gone.object)).toBeUndefined();
    expect(await owners(other.db, gone.ownerPhone)).toHaveLength(1);
    await call(admin.db, "set_object_shared", { p_id: gone.second, p_shared: false });
    expect(await owners(other.db, gone.ownerPhone)).toEqual([]);

    await call(admin.db, "set_records_shared", share(false));
    expect(await clients(other.db)).toEqual([]);
  });

  it("передаёт всё одному агенту, хозяева с тем же телефоном сливаются", async () => {
    const [gone, heir, other, admin] = [await agentWithRecords(), await user("agent"), await user("agent"), await user("admin")];
    const [goneOwner] = await owners(gone.db, gone.ownerPhone);
    await call(gone.db, "save_owner", { p_id: goneOwner!.id, p_data: { phone: gone.ownerPhone, first_name: "Марат", phone2: "+77000000001", note: "ключи у соседки" } });
    const kept = await call<number>(heir.db, "save_owner", { p_id: null, p_data: { phone: gone.ownerPhone, first_name: "Маратик", phone2: "+77000000002", note: "звонить вечером" } });
    await call(admin.db, "dismiss_staff", { p_user: gone.id });
    await call(admin.db, "set_records_shared", { p_user: gone.id, p_shared: true });
    expect(await refused(admin.db, "transfer_records", { p_user: gone.id, p_to: gone.id })).toBe("bad_agent");
    await call(admin.db, "transfer_records", { p_user: gone.id, p_to: heir.id });

    const list = await owners(heir.db, gone.ownerPhone);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ id: kept, first_name: "Маратик", phone2: "+77000000002", note: "звонить вечером\nМарат\n+77000000001\nключи у соседки" });
    expect(await closed(heir.db, gone.object)).toMatchObject({ house: "15А", owner_phone: gone.ownerPhone });
    expect(await clients(heir.db)).toEqual([gone.client]);
    // Были открыты всем, а теперь только у нового агента.
    expect(await closed(other.db, gone.object)).toBeUndefined();
    expect(await owners(other.db)).toEqual([]);
    expect(await clients(other.db)).toEqual([]);
    expect((await call<Data[]>(admin.db, "staff_records")).find((r) => r.agent_id === gone.id)).toBeUndefined();
  });
});

describe("передача рядом с правками", () => {
  it("длинные заметки не обрезаются: передача отказывает и ничего не меняет", async () => {
    const [gone, heir, admin] = [await agentWithRecords(), await user("agent"), await user("admin")];
    const [owner] = await owners(gone.db, gone.ownerPhone);
    const note = (letter: string, length: number) => ({ phone: gone.ownerPhone, first_name: "Марат", note: letter.repeat(length) });
    await call(gone.db, "save_owner", { p_id: owner!.id, p_data: note("а", 6000) });
    const kept = await call<number>(heir.db, "save_owner", { p_id: null, p_data: note("б", 6000) });
    await call(admin.db, "dismiss_staff", { p_user: gone.id });
    expect((await admin.db.rpc("transfer_records", { p_user: gone.id, p_to: heir.id })).error?.code).toBe("23514");
    expect(await owners(admin.db, gone.ownerPhone)).toHaveLength(2);
    await call(heir.db, "save_owner", { p_id: kept, p_data: note("б", 3000) });
    await call(admin.db, "transfer_records", { p_user: gone.id, p_to: heir.id });
    expect((await owners(heir.db, gone.ownerPhone))[0]?.note).toHaveLength(9001);
  });

  it("новый объект прежнего агента не цепляется к переданному хозяину", async () => {
    const [from, to, admin] = [await user("agent"), await user("agent"), await user("admin")];
    for (let i = 0; i < 5; i++) {
      const phone = randomPhone();
      const id = await object(from.db, { owner_phone: phone });
      const [, next] = await Promise.all([call(admin.db, "set_object_agent", { p_id: id, p_to: to.id }), object(from.db, { owner_phone: phone })]);
      const { data } = await server().from("object_private").select("owners(agent_id)").eq("object_id", next).single();
      expect((data as unknown as { owners: { agent_id: string } }).owners.agent_id).toBe(from.id);
    }
  });

  it("передача и правки общедоступных объектов не блокируют друг друга, а файлы считаются точно", async () => {
    const [gone, other, heir, admin] = [await user("agent"), await user("agent"), await user("agent"), await user("admin")];
    const phones = Array.from({ length: 8 }, randomPhone);
    const ids = await Promise.all(phones.map((owner_phone) => object(gone.db, { owner_phone })));
    await call(admin.db, "dismiss_staff", { p_user: gone.id });
    await call(admin.db, "set_records_shared", { p_user: gone.id, p_shared: true });
    const links = await Promise.all(Array.from({ length: 8 }, (_, i) => call<string>(other.db, "add_link", { p_object: ids[0], p_url: `https://example.com/${i}`, p_name: "" })));
    await Promise.all(links.map((p_id) => call(other.db, "remove_extra", { p_id })));
    const files = (await history(admin.db, ids[0]!)).filter((h) => h.event.startsWith("link_"));
    expect(files.map((h) => h.data)).toEqual([{ count: 8 }, { count: 8 }]);

    const edits = ids.map((id, i) => other.db.rpc("save_object", { p_id: id, p_data: { ...FLAT, owner_phone: i % 2 ? phones[i] : randomPhone() } }));
    const [moved, ...saved] = await Promise.all([admin.db.rpc("transfer_records", { p_user: gone.id, p_to: heir.id }), ...edits]);
    expect(moved.error).toBeNull();
    // Успел до передачи или получил отказ, но не взаимную блокировку.
    for (const { error } of saved) expect([undefined, FORBIDDEN]).toContain(error?.code);
    expect((await call<Data[]>(admin.db, "staff_records")).find((r) => r.agent_id === gone.id)).toBeUndefined();
  });
});

describe("один объект", () => {
  it("смена агента: хозяин с другими объектами копируется, без них переходит", async () => {
    const [from, to, admin] = [await agentWithRecords(), await user("agent"), await user("admin")];
    await call(admin.db, "set_object_agent", { p_id: from.object, p_to: to.id });
    expect(await closed(from.db, from.object)).toBeUndefined();
    expect((await closed(to.db, from.object))?.owner_phone).toBe(from.ownerPhone);
    expect(await closed(to.db, from.second)).toBeUndefined();
    expect(await owners(from.db, from.ownerPhone)).toHaveLength(1);
    expect(await owners(to.db, from.ownerPhone)).toHaveLength(1);

    await call(admin.db, "set_object_agent", { p_id: from.second, p_to: to.id });
    expect(await owners(from.db)).toEqual([]);
    expect(await owners(to.db, from.ownerPhone)).toHaveLength(1);

    await call(admin.db, "dismiss_staff", { p_user: from.id });
    expect(await refused(admin.db, "set_object_agent", { p_id: from.object, p_to: from.id })).toBe("bad_agent");
  });

  it("удаляет насовсем только администратор, хозяин остаётся", async () => {
    const [mine, admin] = [await agentWithRecords(), await user("admin")];
    await call(mine.db, "add_photo", { p_object: mine.object, p_id: randomUUID(), p_width: 100, p_height: 100 });
    expect(await refused(mine.db, "delete_object", { p_id: mine.object })).toBe(FORBIDDEN);
    expect((await mine.db.from("objects").delete().eq("id", mine.object)).error?.code).toBe(FORBIDDEN);
    await call(admin.db, "delete_object", { p_id: mine.object });
    expect((await admin.db.from("objects").select("id").eq("id", mine.object)).data).toEqual([]);
    expect(await owners(mine.db, mine.ownerPhone)).toHaveLength(1);
    expect(await server().from("object_history").select("id").eq("object_id", mine.object)).toMatchObject({ error: null, data: [] });
  });
});

describe("история объекта", () => {
  it("записывает, кто и что менял, и видна только тем, кто правит объект", async () => {
    const [mine, other, admin] = [await user("agent"), await user("agent"), await user("admin")];
    const phone = randomPhone();
    const id = await object(mine.db, { owner_phone: phone });
    for (let i = 0; i < 2; i++) await call(mine.db, "add_photo", { p_object: id, p_id: randomUUID(), p_width: 100, p_height: 100 });
    const link = await call<string>(mine.db, "add_link", { p_object: id, p_url: "https://example.com/a", p_name: "" });
    await call(mine.db, "remove_extra", { p_id: link });
    // Сохранили без правок: в истории ничего.
    await object(mine.db, { owner_phone: phone }, id);
    await object(mine.db, { owner_phone: phone, price: 19_000_000, area: 54 }, id);
    await object(mine.db, { owner_phone: randomPhone(), price: 19_000_000, area: 54, house: "16", final_price: 18_000_000 }, id);
    await call(admin.db, "set_object_status", { p_id: id, p_status: "archived" });
    await call(admin.db, "set_object_shared", { p_id: id, p_shared: true });
    await call(admin.db, "set_object_agent", { p_id: id, p_to: other.id });

    const rows = await history(admin.db, id);
    expect(rows.map((h) => [h.event, h.data])).toEqual([
      ["created", {}], ["photo_added", { count: 2 }], ["link_added", { count: 1 }], ["link_removed", { count: 1 }],
      ["price", { from: 20_000_000, to: 19_000_000 }], ["fields", { fields: ["area", "final_price", "house", "owner"] }],
      ["status", { to: "archived" }], ["shared", { to: true }], ["agent", { to: "Тест agent" }],
    ]);
    expect(rows.map((h) => h.actor_id)).toEqual([...Array(6).fill(mine.id), ...Array(3).fill(admin.id)]);

    await call(admin.db, "set_object_shared", { p_id: id, p_shared: false });
    expect(await history(mine.db, id)).toEqual([]);
    expect(await history(other.db, id)).toHaveLength(10);
    expect((await other.db.from("object_history").select("id")).error?.code).toBe(FORBIDDEN);
  });
});
