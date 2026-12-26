"use server";

import { randomUUID } from "node:crypto";
import type { PostgrestError } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { dict } from "@/i18n/server";
import { requireAdmin, requireStaff } from "@/lib/access";
import type { FormState } from "@/lib/form-state";
import { parseObject, STATUSES, type FieldErrors, type Status, type Values } from "@/lib/object";
import { parsePhone } from "@/lib/phone";
import { photoPath, type PhotoRef } from "@/lib/photo-url";
import { supabaseUser } from "@/lib/supabase";

// Права каждого действия проверяет база: всё идёт под сессией сотрудника.

type Result<T = object> = ({ error?: undefined } & T) | { error: string };

async function explain(error: PostgrestError): Promise<{ error: string }> {
  const t = await dict();
  if (error.message === "owner_hidden") return { error: t.object.err.ownerHidden };
  if (error.code === "42501") return { error: t.errors.forbidden };
  if (error.message === "too_many_photos") return { error: t.object.err.tooManyPhotos };
  return { error: t.errors.failed };
}

export async function saveObject(id: number | null, values: Values): Promise<{ id: number } | { error: string; fields?: FieldErrors }> {
  const t = await dict();
  await requireStaff();
  const { data, errors } = parseObject(values);
  if (Object.keys(errors).length) return { error: t.object.err.check, fields: errors };
  const saved = await (await supabaseUser()).rpc("save_object", { p_id: id, p_data: data });
  if (saved.error) return explain(saved.error);
  revalidatePath("/crm/objects", "layout");
  return { id: saved.data as number };
}

export type FoundOwner = { first_name: string | null; last_name: string | null; phone2: string | null; visible: boolean; agent: { id: string; name: string; phone: string; dismissed: boolean } };

/** Кто уже ведёт хозяина с этим телефоном. Чужого хозяина база не раскрывает, только коллегу. */
export async function findOwner(raw: string): Promise<FoundOwner[]> {
  await requireStaff();
  const phone = parsePhone(String(raw));
  if (!phone) return [];
  const db = await supabaseUser();
  const { data } = await db.rpc("find_owner", { p_phone: phone });
  const rows = (data ?? []) as (Omit<FoundOwner, "agent"> & { agent_id: string; agent_name: string })[];
  if (!rows.length) return [];
  const { data: agents } = await db.from("profiles").select("id, phone, status").in("id", rows.map((r) => r.agent_id));
  return rows.map(({ agent_id, agent_name, ...owner }) => {
    const agent = agents?.find((a) => a.id === agent_id);
    const dismissed = agent?.status === "dismissed";
    return { ...owner, agent: { id: agent_id, name: agent_name, phone: dismissed ? "" : agent?.phone ?? "", dismissed } };
  });
}

const isFile = (value: unknown): value is File => value instanceof File && value.type === "image/jpeg" && value.size > 0;

export async function uploadPhoto(object: number, form: FormData): Promise<Result<{ photo: PhotoRef }>> {
  const t = await dict();
  await requireStaff();
  const [full, small] = [form.get("full"), form.get("small")];
  const photo = { id: randomUUID(), width: Number(form.get("width")), height: Number(form.get("height")) };
  if (!isFile(full) || !isFile(small)) return { error: t.errors.failed };
  return store(object, photo, (path, isSmall, files) =>
    files.upload(path, isSmall ? small : full, { contentType: "image/jpeg", cacheControl: "31536000" }));
}

/** Для записи на аренду, созданной из продажи: у каждой записи свои файлы. */
export async function copyPhoto(from: number, photo: PhotoRef, to: number): Promise<Result<{ photo: PhotoRef }>> {
  await requireStaff();
  return store(to, { id: randomUUID(), width: photo.width, height: photo.height }, (path, isSmall, files) =>
    files.copy(photoPath(Number(from), String(photo.id), isSmall), path));
}

type Files = ReturnType<Awaited<ReturnType<typeof supabaseUser>>["storage"]["from"]>;

async function store(object: number, photo: PhotoRef, put: (path: string, small: boolean, files: Files) => Promise<{ error: unknown }>): Promise<Result<{ photo: PhotoRef }>> {
  const t = await dict();
  const db = await supabaseUser();
  const files = db.storage.from("photos");
  const [full, small] = [photoPath(Number(object), photo.id), photoPath(Number(object), photo.id, true)];
  const paths = [full, small];
  const puts = await Promise.all([put(full, false, files), put(small, true, files)]);
  if (puts.some((r) => r.error)) {
    await files.remove(paths);
    return { error: t.errors.failed };
  }
  const { error } = await db.rpc("add_photo", { p_object: object, p_id: photo.id, p_width: photo.width, p_height: photo.height });
  if (error) {
    await files.remove(paths);
    return explain(error);
  }
  return { photo };
}

/** Последний шаг сохранения: убирает лишние фото и ставит порядок, первое главное. */
export async function arrangePhotos(object: number, order: string[], removed: string[]): Promise<Result> {
  await requireStaff();
  const db = await supabaseUser();
  // Часть могла уйти с прошлой попытки, когда ответ не дошёл.
  const { data: left } = await db.from("object_photos").select("id").eq("object_id", object).in("id", removed);
  for (const { id } of left ?? []) {
    const { error } = await db.rpc("remove_photo", { p_id: id });
    if (error) return explain(error);
  }
  if (removed.length) await db.storage.from("photos").remove(removed.flatMap((id) => [photoPath(object, id), photoPath(object, id, true)]));
  const { error } = await db.rpc("order_photos", { p_object: object, p_ids: order });
  if (error) return explain(error);
  revalidatePath("/crm/objects", "layout");
  return {};
}

export async function setStatus(id: number, status: Status): Promise<Result> {
  await requireStaff();
  if (!STATUSES.includes(status)) return { error: (await dict()).errors.failed };
  const { error } = await (await supabaseUser()).rpc("set_object_status", { p_id: id, p_status: status });
  if (error) return explain(error);
  revalidatePath("/crm/objects", "layout");
  return {};
}

export async function setShared(id: number, shared: boolean): Promise<Result> {
  await requireStaff();
  const { error } = await (await supabaseUser()).rpc("set_object_shared", { p_id: id, p_shared: shared });
  if (error) return explain(error);
  revalidatePath("/crm/objects", "layout");
  return {};
}

export async function setAgent(id: number, _: FormState, form: FormData): Promise<FormState> {
  await requireAdmin();
  const { error } = await (await supabaseUser()).rpc("set_object_agent", { p_id: id, p_to: String(form.get("agent") ?? "") });
  if (error?.message === "bad_agent") return { error: (await dict()).errors.badAgent };
  if (error?.code === "23514") return { error: (await dict()).errors.longNotes };
  if (error) return explain(error);
  revalidatePath("/crm", "layout");
  return {};
}

/**
 * Насовсем. Сначала файлы: если хранилище не ответит, объект останется и удаление можно повторить.
 * До них архив: оборвётся на середине, и на сайте не окажется квартиры без фото.
 */
export async function deleteObject(id: number): Promise<FormState> {
  const t = await dict();
  await requireAdmin();
  const db = await supabaseUser();
  const archived = await db.rpc("set_object_status", { p_id: id, p_status: "archived" });
  if (archived.error) return explain(archived.error);
  for (const bucket of ["photos", "videos", "documents"]) {
    const files = db.storage.from(bucket);
    const { data, error } = await files.list(String(Number(id)), { limit: 1000 });
    const failed = error ?? (data.length ? (await files.remove(data.map((file) => `${Number(id)}/${file.name}`))).error : null);
    if (failed) {
      revalidatePath("/crm", "layout");
      return { error: t.object.manage.removeFailed };
    }
  }
  const { error } = await db.rpc("delete_object", { p_id: id });
  if (error) return explain(error);
  revalidatePath("/crm", "layout");
  redirect("/crm/objects");
}
