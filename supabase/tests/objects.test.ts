import type { SupabaseClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { cleanUp, enter, guest, randomPhone, server, signIn, staff } from "./helpers";

afterEach(cleanUp);

const FORBIDDEN = "42501";
const flat = (phone = randomPhone(), extra: Record<string, unknown> = {}) => ({
  deal: "sale", district: "karatau", rooms: 2, price: 28_500_000, street: "мкр Нурсат", features: ["balcony"],
  house: "15А", flat: "47", entrance: "2", final_price: 27_000_000, note: "ключи у соседки",
  owner_phone: phone, owner_first_name: "Марат", owner_last_name: "Сейтов", ...extra,
});
const user = async (role: "admin" | "agent") => {
  const person = await staff(role);
  return { ...person, db: (await enter(person, "ноутбук")).client };
};
async function save(db: SupabaseClient, data: Record<string, unknown>, id: number | null = null) {
  const result = await db.rpc("save_object", { p_id: id, p_data: data });
  if (result.error) throw result.error;
  return result.data as number;
}
const hidden = (db: SupabaseClient, id: number) => db.rpc("object_closed", { p_ids: [id] });
const ownersOf = async (agent: string) =>
  (await server().from("owners").select("first_name, last_name, object_private(object_id)").eq("agent_id", agent)).data!;

describe("закрытые данные", () => {
  it("свой агент и администратор видят всё, чужой только открытое", async () => {
    const [mine, other, admin] = [await user("agent"), await user("agent"), await user("admin")];
    const phone = randomPhone();
    const id = await save(mine.db, flat(phone));
    const full = [{ house: "15А", flat: "47", final_price: 27_000_000, note: "ключи у соседки", owner_phone: phone }];
    expect((await hidden(mine.db, id)).data).toMatchObject(full);
    expect((await hidden(admin.db, id)).data).toMatchObject(full);

    expect((await other.db.from("objects").select("price, street, agent_id").eq("id", id)).data).toEqual([
      { price: 28_500_000, street: "мкр Нурсат", agent_id: mine.id },
    ]);
    expect((await hidden(other.db, id)).data).toEqual([]);
  });

  it("таблицы с закрытым не читаются даже владельцем данных, в том числе приблизительным счётом", async () => {
    const mine = await user("agent");
    await save(mine.db, flat());
    for (const table of ["owners", "object_private"]) {
      expect((await mine.db.from(table).select("*")).error?.code, table).toBe(FORBIDDEN);
      expect((await mine.db.from(table).select("*", { count: "planned" })).count, table).toBeNull();
    }
  });

  it("открытая таблица не содержит закрытых колонок", async () => {
    const mine = await user("agent");
    await save(mine.db, flat());
    const { data } = await mine.db.from("objects").select("*").limit(1).single();
    for (const key of ["house", "flat", "entrance", "final_price", "note", "owner_id", "owner_phone"]) expect(data).not.toHaveProperty(key);
  });

  it("гость и вход мимо сайта не видят ничего", async () => {
    const mine = await user("agent");
    await save(mine.db, flat());
    const { client } = await signIn(mine);
    for (const table of ["objects", "object_private", "owners", "object_photos"]) {
      expect((await guest().from(table).select("*")).error?.code, table).toBe(FORBIDDEN);
      expect((await client.from(table).select("*")).data ?? [], table).toEqual([]);
    }
    expect((await client.rpc("object_closed", { p_ids: [1001, 1002, 1003] })).data).toEqual([]);
    expect((await guest().rpc("object_closed", { p_ids: [1001] })).error?.code).toBe(FORBIDDEN);
    expect((await client.rpc("save_object", { p_id: null, p_data: flat() })).error?.code).toBe(FORBIDDEN);
    expect((await guest().rpc("find_owner", { p_phone: "+77000000000" })).error?.code).toBe(FORBIDDEN);
  });
});

describe("правка", () => {
  it("чужой объект не правится ни функцией, ни таблицей", async () => {
    const [mine, other] = [await user("agent"), await user("agent")];
    const id = await save(mine.db, flat());
    const calls: [string, Record<string, unknown>][] = [
      ["save_object", { p_id: id, p_data: flat() }],
      ["set_object_status", { p_id: id, p_status: "archived" }],
      ["set_object_shared", { p_id: id, p_shared: true }],
      ["add_photo", { p_object: id, p_id: randomUUID(), p_width: 10, p_height: 10 }],
      ["order_photos", { p_object: id, p_ids: [] }],
      ["remove_photo", { p_id: randomUUID() }],
    ];
    for (const [name, args] of calls) expect((await other.db.rpc(name, args)).error?.code, name).toBe(FORBIDDEN);
    expect((await mine.db.from("objects").update({ price: 5000 }).eq("id", id)).error?.code).toBe(FORBIDDEN);
    expect((await mine.db.rpc("set_object_shared", { p_id: id, p_shared: true })).error?.code).toBe(FORBIDDEN);
  });

  it("агент меняет свой объект, служебные поля из данных не берутся", async () => {
    const [mine, other] = [await user("agent"), await user("agent")];
    const phone = randomPhone();
    const id = await save(mine.db, flat(phone, { agent_id: other.id, is_shared: true, status: "archived", id: 5 }));
    await save(mine.db, flat(phone, { price: 27_900_000, owner_first_name: null, deal: "rent" }), id);
    const { data } = await mine.db.from("objects").select("agent_id, is_shared, status, price, deal").eq("id", id).single();
    expect(data).toEqual({ agent_id: mine.id, is_shared: false, status: "active", price: 27_900_000, deal: "sale" });
    expect(await ownersOf(mine.id)).toMatchObject([{ first_name: null, last_name: "Сейтов" }]);
    expect((await mine.db.rpc("set_object_status", { p_id: id, p_status: "closed" })).error).toBeNull();
  });

  it("неверные значения не сохраняются, хозяин при этом не остаётся", async () => {
    const mine = await user("agent");
    for (const extra of [{ floor: 9, floors: 5 }, { district: "almaty" }, { features: ["pool"] }, { price: 0 }, { rooms: null }]) {
      expect((await mine.db.rpc("save_object", { p_id: null, p_data: flat(randomPhone(), extra) })).error, JSON.stringify(extra)).not.toBeNull();
    }
    expect(await ownersOf(mine.id)).toEqual([]);
  });
});

describe("хозяева", () => {
  it("второй объект с тем же телефоном привязывается к тому же хозяину и не стирает имя", async () => {
    const mine = await user("agent");
    const phone = randomPhone();
    await save(mine.db, flat(phone));
    await save(mine.db, flat(phone, { deal: "rent", price: 150_000, owner_first_name: null, owner_last_name: null }));
    expect(await ownersOf(mine.id)).toMatchObject([
      { first_name: "Марат", object_private: [{}, {}] },
    ]);
  });

  it("чужой хозяин по телефону: только имя коллеги", async () => {
    const [mine, other] = [await user("agent"), await user("agent")];
    const phone = randomPhone();
    await save(mine.db, flat(phone));
    expect((await other.db.rpc("find_owner", { p_phone: phone })).data).toEqual([
      { first_name: null, last_name: null, phone2: null, agent_id: mine.id, agent_name: "Тест agent", visible: false },
    ]);
    expect((await mine.db.rpc("find_owner", { p_phone: phone })).data).toMatchObject([{ first_name: "Марат", visible: true }]);
    // Запись коллеги не мешает завести своего хозяина с тем же телефоном.
    await save(other.db, flat(phone, { owner_first_name: "М." }));
    expect(await ownersOf(other.id)).toMatchObject([{ first_name: "М." }]);
  });
});

describe("смена хозяина у объекта", () => {
  it("не переименовывает того, кто уже записан с этим телефоном", async () => {
    const mine = await user("agent");
    const [marat, asel] = [randomPhone(), randomPhone()];
    const first = await save(mine.db, flat(marat));
    await save(mine.db, flat(asel, { owner_first_name: "Асель", owner_last_name: null }));
    await save(mine.db, flat(asel), first);
    expect((await hidden(mine.db, first)).data).toMatchObject([{ owner_first_name: "Асель", owner_last_name: "Сейтов", owner_phone: asel }]);
    await save(mine.db, flat(asel, { owner_last_name: "Нурова", owner_first_name: "Асель" }), first);
    expect((await hidden(mine.db, first)).data).toMatchObject([{ owner_first_name: "Асель", owner_last_name: "Нурова" }]);
  });
});

describe("общедоступный объект", () => {
  it("открывает этот объект и его хозяина, но не другие объекты хозяина", async () => {
    const [mine, other, admin] = [await user("agent"), await user("agent"), await user("admin")];
    const phone = randomPhone();
    const open = await save(mine.db, flat(phone));
    const closed = await save(mine.db, flat(phone));
    expect((await admin.db.rpc("set_object_shared", { p_id: open, p_shared: true })).error).toBeNull();
    expect((await hidden(other.db, open)).data).toHaveLength(1);
    expect((await hidden(other.db, closed)).data).toEqual([]);
    await save(other.db, flat(phone, { price: 26_000_000 }), open);
    const { data } = await mine.db.from("objects").select("price, agent_id, updated_by").eq("id", open).single();
    expect(data).toEqual({ price: 26_000_000, agent_id: mine.id, updated_by: other.id });
    await admin.db.rpc("set_object_shared", { p_id: open, p_shared: false });
    expect((await hidden(other.db, open)).data).toEqual([]);
  });

  it("через него нельзя вытащить другого хозяина этого агента", async () => {
    const [mine, other, admin] = [await user("agent"), await user("agent"), await user("admin")];
    const secret = randomPhone();
    await save(mine.db, flat(secret));
    const open = await save(mine.db, flat());
    await admin.db.rpc("set_object_shared", { p_id: open, p_shared: true });
    expect((await other.db.rpc("save_object", { p_id: open, p_data: flat(secret) })).error?.message).toBe("owner_hidden");
  });
});

describe("фото", () => {
  const file = new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], { type: "image/jpeg" });
  it("загружает и удаляет только тот, кто правит объект", async () => {
    const [mine, other] = [await user("agent"), await user("agent")];
    const id = await save(mine.db, flat());
    const photo = randomUUID();
    const path = `${id}/${photo}.jpg`;
    const photos = (db: SupabaseClient) => db.storage.from("photos");
    expect((await photos(other.db).upload(path, file)).error).not.toBeNull();
    expect((await photos(guest()).upload(path, file)).error).not.toBeNull();
    expect((await photos(mine.db).upload("chuzhoe/imya.jpg", file)).error).not.toBeNull();
    expect((await photos(mine.db).upload(path, file)).error).toBeNull();
    expect((await photos(other.db).remove([path])).data).toEqual([]);
    expect((await mine.db.rpc("add_photo", { p_object: id, p_id: photo, p_width: 1600, p_height: 1200 })).error).toBeNull();
    expect((await other.db.from("object_photos").select("id").eq("object_id", id)).data).toEqual([{ id: photo }]);
    expect((await mine.db.rpc("remove_photo", { p_id: photo })).error).toBeNull();
    expect((await photos(mine.db).remove([path])).data).toHaveLength(1);
  });

  it("порядок и лимит в 30 фото", async () => {
    const mine = await user("agent");
    const id = await save(mine.db, flat());
    const ids = Array.from({ length: 30 }, () => randomUUID());
    for (const p of ids) await mine.db.rpc("add_photo", { p_object: id, p_id: p, p_width: 10, p_height: 10 });
    expect((await mine.db.rpc("add_photo", { p_object: id, p_id: randomUUID(), p_width: 10, p_height: 10 })).error?.message).toBe("too_many_photos");
    const order = ids.toReversed();
    await mine.db.rpc("order_photos", { p_object: id, p_ids: order });
    const { data } = await server().from("object_photos").select("id").eq("object_id", id).order("position");
    expect(data!.map((p) => p.id)).toEqual(order);
  });
});

describe("поиск", () => {
  it("закрытое находится только в объектах, которые можно править", async () => {
    const [mine, other, admin] = [await user("agent"), await user("agent"), await user("admin")];
    const phone = randomPhone();
    const word = `жк${phone.slice(-6)}`;
    const id = await save(mine.db, flat(phone, { complex: `Нур ${word}`, flat: `${phone.slice(-5)}Б` }));
    const find = async (db: SupabaseClient, q: string) => ((await db.rpc("search_objects", { p_query: q }).select("id")).data as { id: number }[] | null)?.map((o) => o.id);
    for (const q of [word.toUpperCase(), `нурсат ${word}`, String(id)]) for (const u of [mine, other, admin]) expect(await find(u.db, q), q).toEqual([id]);
    const national = `8 ${phone.slice(2, 5)} ${phone.slice(5, 8)}-${phone.slice(8)}`;
    for (const q of [phone, national, `${phone.slice(-5)}б`, `${word} сейтов`, `${word} соседки`, `15а, ${word}`]) {
      expect(await find(mine.db, q), q).toEqual([id]);
      expect(await find(admin.db, q), q).toEqual([id]);
      expect(await find(other.db, q), q).toEqual([]);
    }
    expect(await find(mine.db, `${word} %`)).toEqual([]);
    expect(await find(mine.db, "  ")).toEqual([]);
    // Приблизительный счёт не должен отличать чужой телефон от несуществующего.
    const planned = async (q: string) => (await other.db.rpc("search_objects", { p_query: q }, { count: "planned" }).select("id")).count;
    expect(await planned(phone)).toBe(await planned("+77009999999"));
    expect((await guest().rpc("search_objects", { p_query: word })).error?.code).toBe(FORBIDDEN);
    expect((await (await signIn(mine)).client.rpc("search_objects", { p_query: word })).error?.code).toBe(FORBIDDEN);
  });

  it("последний этаж считает база", async () => {
    const mine = await user("agent");
    const ids = [await save(mine.db, flat(randomPhone(), { floor: 5, floors: 5 })), await save(mine.db, flat(randomPhone(), { floor: 4, floors: 5 })), await save(mine.db, flat())];
    const { data } = await mine.db.from("objects").select("last_floor").in("id", ids).order("id");
    expect(data!.map((o) => o.last_floor)).toEqual([true, false, null]);
  });
});
