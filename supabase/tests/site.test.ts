import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, describe, expect, it } from "vitest";
import { cleanUp, enter, guest, randomPhone, staff } from "./helpers";

afterEach(cleanUp);

// Метка в ЖК: в базе могут быть и другие объекты.
async function flat(db: SupabaseClient, complex: string, extra: Record<string, unknown> = {}) {
  const { data, error } = await db.rpc("save_object", {
    p_id: null,
    p_data: {
      deal: "sale", district: "karatau", rooms: 2, price: 20_000_000, complex, landmark: "рядом с парком", street: "Тайнаяулица",
      house: "15А", flat: "77", features: ["balcony", "pledged"], owner_phone: randomPhone(), owner_first_name: "Скрытый", final_price: 19_000_000, note: "секретно", ...extra,
    },
  });
  if (error) throw error;
  return data as number;
}
const find = async (query: string) => {
  const { data, error } = await guest().rpc("site_objects", { p_query: query });
  if (error) throw error;
  return data as Record<string, unknown>[];
};

describe("публичный сайт", () => {
  it("гость видит активный объект без улицы, агента и закрытого", async () => {
    const { client } = await enter(await staff("agent"), "ноутбук");
    const complex = `жк${randomUUID()}`;
    const id = await flat(client, complex);
    const rows = await find(`${complex} ПАРКОМ`);
    expect(rows.map((o) => o.id)).toEqual([id]);
    for (const key of ["street", "agent_id", "is_shared", "status", "updated_by", "house", "flat", "final_price", "note"]) expect(rows[0]).not.toHaveProperty(key);
    expect(rows[0]!.features).toEqual(["balcony"]);
    expect((await guest().rpc("site_objects", { p_query: complex }).contains("features", ["pledged"])).data).toEqual([]);
    expect(JSON.stringify(rows)).not.toMatch(/Тайнаяулица|15А|Скрытый|19000000|секретно/);
    expect((await find(String(id))).map((o) => o.id)).toContain(id);
    for (const secret of ["тайнаяулица", "15А", "скрытый", "секретно"]) expect(await find(`${complex} ${secret}`), secret).toEqual([]);
  });

  it("длинный запрос гостя не разрастается", async () => {
    const { client } = await enter(await staff("agent"), "ноутбук");
    const complex = `жк${randomUUID()}`;
    const id = await flat(client, complex);
    expect((await find(`${complex} ${"парком ".repeat(8)}`)).map((o) => o.id)).toEqual([id]);
  });

  it("фильтр по скрытой колонке не проходит", async () => {
    for (const column of ["street", "agent_id", "status"]) {
      expect((await guest().rpc("site_objects", {}).eq(column, "x")).error?.code, column).toBe("42703");
    }
  });

  it("неактивные объекты и их фото на сайт не попадают", async () => {
    const { client } = await enter(await staff("agent"), "ноутбук");
    const complex = `жк${randomUUID()}`;
    const id = await flat(client, complex);
    const photo = randomUUID();
    expect((await client.rpc("add_photo", { p_object: id, p_id: photo, p_width: 800, p_height: 600 })).error).toBeNull();
    const photos = async () => (await guest().rpc("site_photos", { p_objects: [id] })).data;
    expect(await photos()).toEqual([{ object_id: id, id: photo, width: 800, height: 600 }]);
    for (const status of ["closed", "inactive", "archived"]) {
      expect((await client.rpc("set_object_status", { p_id: id, p_status: status })).error).toBeNull();
      expect(await find(complex), status).toEqual([]);
      expect(await photos(), status).toEqual([]);
    }
  });

  it("таблицы и функции CRM гостю закрыты", async () => {
    for (const table of ["objects", "object_photos", "object_private", "owners", "clients", "profiles"]) {
      expect((await guest().from(table).select("*")).error?.code, table).toBe("42501");
    }
    expect((await guest().rpc("search_objects", { p_query: "1" })).error?.code).toBe("42501");
    expect((await guest().rpc("site_photos", { p_objects: Array.from({ length: 101 }, (_, i) => i) })).error?.code).toBe("22023");
  });
});
