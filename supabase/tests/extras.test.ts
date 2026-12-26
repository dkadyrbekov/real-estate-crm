import type { SupabaseClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { cleanUp, enter, guest, randomPhone, server, signIn, staff } from "./helpers";

const uploaded: [string, string][] = [];
afterEach(async () => {
  for (const [bucket, path] of uploaded.splice(0)) await server().storage.from(bucket).remove([path]);
  await cleanUp();
});

const FORBIDDEN = "42501";
const user = async (role: "admin" | "agent") => {
  const person = await staff(role);
  return { ...person, db: (await enter(person, "ноутбук")).client };
};
async function newObject(db: SupabaseClient) {
  const { data, error } = await db.rpc("save_object", { p_id: null, p_data: { deal: "sale", district: "karatau", rooms: 2, price: 28_500_000, owner_phone: randomPhone() } });
  if (error) throw error;
  return data as number;
}
const TYPES = { video: ["mp4", "video/mp4"], document: ["pdf", "application/pdf"] } as const;
async function upload(db: SupabaseClient, object: number, kind: keyof typeof TYPES, id = randomUUID()) {
  const [ext, type] = TYPES[kind];
  const path = `${object}/${id}.${ext}`;
  uploaded.push([`${kind}s`, path]);
  return { id, path, ...(await db.storage.from(`${kind}s`).upload(path, new Blob(["12345"], { type }), { contentType: type })) };
}
async function addFile(db: SupabaseClient, object: number, kind: keyof typeof TYPES) {
  const file = await upload(db, object, kind);
  if (file.error) throw file.error;
  const { error } = await db.rpc("add_file", { p_object: object, p_id: file.id, p_kind: kind, p_ext: TYPES[kind][0], p_name: "Техпаспорт" });
  if (error) throw error;
  return file;
}
const extras = async (db: SupabaseClient, object: number) => ((await db.rpc("object_extras_of", { p_object: object })).data as { kind: string }[]).map((e) => e.kind).sort();

describe("видео, документы и ссылки", () => {
  it("документы и ссылки видят свой агент и администратор, чужой только видео, гость ничего", async () => {
    const [mine, other, admin] = [await user("agent"), await user("agent"), await user("admin")];
    const id = await newObject(mine.db);
    await addFile(mine.db, id, "video");
    const file = await addFile(mine.db, id, "document");
    expect((await mine.db.rpc("add_link", { p_object: id, p_url: "https://example.com/rolik", p_name: "Ролик" })).error).toBeNull();

    for (const { db } of [mine, admin]) expect(await extras(db, id)).toEqual(["document", "link", "video"]);
    expect(await extras(other.db, id)).toEqual(["video"]);
    expect((await guest().rpc("object_extras_of", { p_object: id })).error?.code).toBe(FORBIDDEN);
    expect((await mine.db.rpc("object_extras_of", { p_object: id })).data).toEqual(expect.arrayContaining([expect.objectContaining({ kind: "document", name: "Техпаспорт", size: 5 })]));

    const read = (db: SupabaseClient) => db.storage.from("documents");
    expect((await read(mine.db).download(file.path)).error).toBeNull();
    expect((await read(admin.db).createSignedUrl(file.path, 60)).error).toBeNull();
    for (const db of [other.db, guest()]) {
      expect((await read(db).download(file.path)).error).not.toBeNull();
      expect((await read(db).createSignedUrl(file.path, 60)).error).not.toBeNull();
      expect((await read(db).list(String(id))).data).toEqual([]);
    }
    expect((await fetch(read(mine.db).getPublicUrl(file.path).data.publicUrl)).ok).toBe(false);

    // Общедоступный объект открыт всем агентам вместе с документами.
    expect((await admin.db.rpc("set_object_shared", { p_id: id, p_shared: true })).error).toBeNull();
    expect(await extras(other.db, id)).toEqual(["document", "link", "video"]);
  });

  it("чужой не загружает, не добавляет и не удаляет", async () => {
    const [mine, other] = [await user("agent"), await user("agent")];
    const id = await newObject(mine.db);
    const file = await addFile(mine.db, id, "document");
    expect((await upload(other.db, id, "video")).error).not.toBeNull();
    expect((await other.db.storage.from("documents").createSignedUploadUrl(`${id}/${randomUUID()}.pdf`)).error).not.toBeNull();
    expect((await other.db.rpc("add_link", { p_object: id, p_url: "https://example.com/x", p_name: "" })).error?.code).toBe(FORBIDDEN);
    expect((await other.db.rpc("add_file", { p_object: id, p_id: file.id, p_kind: "document", p_ext: "pdf", p_name: "" })).error?.code).toBe(FORBIDDEN);
    expect((await other.db.rpc("remove_extra", { p_id: file.id })).error?.code).toBe(FORBIDDEN);
    await other.db.storage.from("documents").remove([file.path]);
    expect((await mine.db.storage.from("documents").download(file.path)).error).toBeNull();

    expect((await mine.db.rpc("remove_extra", { p_id: file.id })).data).toEqual([{ bucket: "documents", path: file.path }]);
    expect((await mine.db.storage.from("documents").remove([file.path])).data).toHaveLength(1);
    expect(await extras(mine.db, id)).toEqual([]);
  });

  it("таблица закрыта, а вход мимо сайта не открывает ничего", async () => {
    const mine = await user("agent");
    const id = await newObject(mine.db);
    await addFile(mine.db, id, "video");
    expect((await mine.db.from("object_extras").select("*", { count: "planned" })).error?.code).toBe(FORBIDDEN);
    const { client } = await signIn(await staff("agent"));
    expect((await client.rpc("object_extras_of", { p_object: id })).data).toEqual([]);
  });

  it("на сайте видео только активного объекта", async () => {
    const mine = await user("agent");
    const id = await newObject(mine.db);
    const video = await addFile(mine.db, id, "video");
    await addFile(mine.db, id, "document");
    const seen = async () => (await guest().rpc("site_videos", { p_object: id })).data;
    expect(await seen()).toEqual([{ id: video.id, ext: "mp4" }]);
    await mine.db.rpc("set_object_status", { p_id: id, p_status: "archived" });
    expect(await seen()).toEqual([]);
  });

  it("не принимает опасную ссылку, файл, которого нет, и лишнее", async () => {
    const mine = await user("agent");
    const id = await newObject(mine.db);
    const link = (url: string) => mine.db.rpc("add_link", { p_object: id, p_url: url, p_name: "" });
    for (const url of ["javascript:alert(1)", "ftp://a.kz/x", "https://", ""]) expect((await link(url)).error?.code, url).toBe("23514");
    expect((await mine.db.rpc("add_file", { p_object: id, p_id: randomUUID(), p_kind: "document", p_ext: "pdf", p_name: "" })).error?.message).toBe("no_file");
    expect((await mine.db.storage.from("documents").upload(`${id}/${randomUUID()}.html`, new Blob(["<b>"], { type: "text/html" }))).error).not.toBeNull();
    const results = await Promise.all(Array.from({ length: 22 }, (_, i) => link(`https://example.com/${i}`)));
    expect(results.filter((r) => !r.error)).toHaveLength(20);
    expect(results.find((r) => r.error)?.error?.message).toBe("too_many_extras");
  });
});
