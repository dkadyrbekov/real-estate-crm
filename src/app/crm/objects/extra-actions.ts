"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { dict } from "@/i18n/server";
import { requireStaff } from "@/lib/access";
import { cleanLink, FILE_TYPES, filePath, type Extra, type FileKind } from "@/lib/extras";
import { supabaseUser } from "@/lib/supabase";

// Права каждого действия проверяет база: всё идёт под сессией сотрудника.

type Result<T = object> = ({ error?: undefined } & T) | { error: string };

async function explain(error: { code?: string; message: string }): Promise<{ error: string }> {
  const t = await dict();
  if (error.code === "42501") return { error: t.errors.forbidden };
  if (error.message === "too_many_extras") return { error: t.object.extras.tooMany };
  return { error: t.errors.failed };
}

const known = (kind: FileKind, ext: string) => Object.hasOwn(FILE_TYPES, kind) && Object.hasOwn(FILE_TYPES[kind], ext);

/** Разовый адрес, по которому браузер сам отдаёт файл хранилищу: через сервер сайта 50 МБ не проходят. */
export async function prepareUpload(object: number, kind: FileKind, ext: string): Promise<Result<{ id: string; url: string }>> {
  const t = await dict();
  await requireStaff();
  if (!known(kind, ext)) return { error: t.errors.failed };
  const id = randomUUID();
  const { data, error } = await (await supabaseUser()).storage.from(`${kind}s`).createSignedUploadUrl(filePath(Number(object), id, ext));
  return error ? { error: t.errors.failed } : { id, url: data.signedUrl };
}

/** Файл уже в хранилище: записывает его к объекту. */
export async function attachFile(object: number, id: string, kind: FileKind, ext: string, name: string): Promise<Result> {
  const t = await dict();
  await requireStaff();
  if (!known(kind, ext)) return { error: t.errors.failed };
  const db = await supabaseUser();
  const { error } = await db.rpc("add_file", { p_object: object, p_id: id, p_kind: kind, p_ext: ext, p_name: name });
  if (!error) return {};
  await db.storage.from(`${kind}s`).remove([filePath(Number(object), String(id), ext)]);
  return explain(error);
}

export async function addLink(object: number, url: string, name: string): Promise<Result<{ extra: Extra }>> {
  const t = await dict();
  await requireStaff();
  const clean = cleanLink(String(url));
  if (!clean) return { error: t.object.extras.linkBad };
  const { data, error } = await (await supabaseUser()).rpc("add_link", { p_object: object, p_url: clean, p_name: name });
  if (error) return explain(error);
  return { extra: { id: data as string, kind: "link", name: name || null, url: clean, ext: null, size: null } };
}

export async function removeExtras(ids: string[]): Promise<Result> {
  await requireStaff();
  const db = await supabaseUser();
  for (const id of ids) {
    const { data, error } = await db.rpc("remove_extra", { p_id: id });
    if (error) return explain(error);
    for (const { bucket, path } of data as { bucket: string; path: string }[]) await db.storage.from(bucket).remove([path]);
  }
  return {};
}

export async function extrasSaved(): Promise<void> {
  await requireStaff();
  revalidatePath("/crm/objects", "layout");
}
