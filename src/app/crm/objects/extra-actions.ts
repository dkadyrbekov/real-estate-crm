"use server";

import { revalidatePath } from "next/cache";
import { dict } from "@/i18n/server";
import { requireStaff } from "@/lib/access";
import { cleanLink, FILE_TYPES, filePath, type Extra, type FileKind } from "@/lib/extras";
import { extrasOf } from "@/lib/objects";
import { supabaseUser } from "@/lib/supabase";

// Права каждого действия проверяет база: всё идёт под сессией сотрудника.

type Result<T = object> = ({ error?: undefined } & T) | { error: string };

async function explain(error: { code?: string; message: string }): Promise<{ error: string }> {
  const t = await dict();
  if (error.code === "42501") return { error: t.errors.forbidden };
  if (error.message === "too_many_extras") return { error: t.object.extras.tooMany };
  return { error: t.errors.failed };
}

const known = (id: string, kind: FileKind, ext: string) => /^[0-9a-f-]{36}$/.test(id) && Object.hasOwn(FILE_TYPES, kind) && Object.hasOwn(FILE_TYPES[kind], ext);

/** Разовый адрес, по которому браузер сам отдаёт файл хранилищу: через сервер сайта 50 МБ не проходят. url null: файл уже там с прошлой попытки. */
export async function prepareUpload(object: number, id: string, kind: FileKind, ext: string): Promise<Result<{ url: string | null }>> {
  const t = await dict();
  await requireStaff();
  if (!known(id, kind, ext)) return { error: t.errors.failed };
  const { data, error } = await (await supabaseUser()).storage.from(`${kind}s`).createSignedUploadUrl(filePath(Number(object), id, ext));
  if (error) return /already exists/i.test(error.message) ? { url: null } : { error: t.errors.failed };
  return { url: data.signedUrl };
}

/** Файл уже в хранилище: записывает его к объекту. */
export async function attachFile(object: number, id: string, kind: FileKind, ext: string, name: string): Promise<Result> {
  const t = await dict();
  await requireStaff();
  if (!known(id, kind, ext)) return { error: t.errors.failed };
  // Прошлая попытка записала файл, но ответ не дошёл.
  if ((await extrasOf(Number(object))).some((x) => x.id === id)) return {};
  const db = await supabaseUser();
  const { error } = await db.rpc("add_file", { p_object: object, p_id: id, p_kind: kind, p_ext: ext, p_name: name });
  if (!error) return {};
  await db.storage.from(`${kind}s`).remove([filePath(Number(object), id, ext)]);
  return explain(error);
}

export async function addLink(object: number, url: string, name: string): Promise<Result<{ extra: Extra }>> {
  const t = await dict();
  await requireStaff();
  const clean = cleanLink(String(url));
  if (!clean) return { error: t.object.extras.linkBad };
  // Та же ссылка уже есть: прошлая попытка записала её, но ответ не дошёл.
  const same = (await extrasOf(Number(object))).find((x) => x.url === clean && (x.name ?? "") === name);
  if (same) return { extra: same };
  const { data, error } = await (await supabaseUser()).rpc("add_link", { p_object: object, p_url: clean, p_name: name });
  if (error) return explain(error);
  return { extra: { id: data as string, kind: "link", name: name || null, url: clean, ext: null, size: null } };
}

/** Сначала файл, потом запись о нём: если хранилище не ответило, запись остаётся и удаление можно повторить. */
export async function removeExtras(object: number, items: Pick<Extra, "id" | "kind" | "ext">[]): Promise<Result> {
  const t = await dict();
  await requireStaff();
  const db = await supabaseUser();
  const recorded = new Set((await extrasOf(Number(object))).map((x) => x.id));
  for (const { id, kind, ext } of items) {
    if (kind !== "link") {
      if (!ext || !known(id, kind, ext)) return { error: t.errors.failed };
      const { error } = await db.storage.from(`${kind}s`).remove([filePath(Number(object), id, ext)]);
      if (error) return { error: t.errors.failed };
    }
    // Записи может не быть: файл загрузился, но к объекту не попал, или его уже убрали.
    if (!recorded.has(id)) continue;
    const { error } = await db.rpc("remove_extra", { p_id: id });
    if (error) return explain(error);
  }
  return {};
}

export async function extrasSaved(): Promise<void> {
  await requireStaff();
  revalidatePath("/crm/objects", "layout");
}
