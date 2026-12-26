"use server";

import type { PostgrestError } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import type { Dict } from "@/i18n";
import { dict } from "@/i18n/server";
import { requireAdmin } from "@/lib/access";
import type { FormState } from "@/lib/form-state";
import { authEmail, formatPhone, parsePhone } from "@/lib/phone";
import { supabaseServer, supabaseUser } from "@/lib/supabase";
import { tempPassword } from "@/lib/temp-password";

// Права каждого действия проверяет база: функции вызываются под сессией администратора, а не секретным ключом.

const text = (data: FormData, name: string) => String(data.get(name) ?? "").trim();

function explain(t: Dict, error: PostgrestError): FormState {
  if (error.code === "42501") return { error: t.errors.forbidden };
  if (error.code === "23505") return { error: t.errors.taken };
  if (error.message === "slots_in_use") return { error: t.errors.slotsInUse };
  if (error.message === "not_dismissed") return { error: t.errors.stale };
  if (error.message === "not_ready") return { error: t.errors.notReady };
  return { error: t.errors.failed };
}

function person(t: Dict, data: FormData): { error: string } | { name: string; phone: string } {
  const name = text(data, "name");
  const phone = parsePhone(text(data, "phone"));
  if (name.length < 2 || name.length > 80) return { error: t.errors.name };
  return phone ? { name, phone } : { error: t.errors.phone };
}

async function secret(t: Dict, id: string, phone: string, password: string): Promise<FormState> {
  const host = (await headers()).get("host");
  const message = t.staff.message(`https://${host}/login`, formatPhone(phone), password);
  return { secret: { password, message, whatsapp: `https://wa.me/${phone.slice(1)}?text=${encodeURIComponent(message)}`, href: `/crm/staff/${id}` } };
}

export async function addStaff(_: FormState, data: FormData): Promise<FormState> {
  const t = await dict();
  await requireAdmin();
  const who = person(t, data);
  if ("error" in who) return who;

  const server = supabaseServer();
  const password = tempPassword();
  const created = await server.auth.admin.createUser({ email: authEmail(who.phone), password, email_confirm: true });
  if (created.error) return { error: created.error.code === "email_exists" ? t.errors.taken : t.errors.failed };
  const id = created.data.user.id;
  const { error } = await (await supabaseUser()).rpc("add_staff", {
    p_user: id, p_name: who.name, p_phone: who.phone,
    p_role: data.get("role") === "admin" ? "admin" : "agent",
    p_slots: Number(data.get("slots")) || 1,
  });
  if (error) {
    await server.auth.admin.deleteUser(id);
    return explain(t, error);
  }
  revalidatePath("/crm/staff");
  return secret(t, id, who.phone, password);
}

export async function resetPassword(id: string): Promise<FormState> {
  const t = await dict();
  await requireAdmin();
  const user = await supabaseUser();
  const { data: target } = await user.from("profiles").select("phone").eq("id", id).maybeSingle();
  if (!target) return { error: t.errors.forbidden };
  const before = await user.rpc("start_password_reset", { p_user: id });
  if (before.error) return explain(t, before.error);
  const password = tempPassword();
  const changed = await supabaseServer().auth.admin.updateUserById(id, { password });
  if (changed.error) return { error: t.errors.failed };
  // Второй раз: до смены пароля ещё можно было войти со старым.
  const after = await user.rpc("start_password_reset", { p_user: id });
  if (after.error) return explain(t, after.error);
  return secret(t, id, target.phone, password);
}

export async function updateStaff(id: string, _: FormState, data: FormData): Promise<FormState> {
  const t = await dict();
  await requireAdmin();
  const who = person(t, data);
  if ("error" in who) return who;
  const user = await supabaseUser();
  const { data: old } = await user.from("profiles").select("full_name, phone").eq("id", id).maybeSingle();
  if (!old) return { error: t.errors.forbidden };
  const { error } = await user.rpc("update_staff", { p_user: id, p_name: who.name, p_phone: who.phone });
  if (error) return explain(t, error);
  if (old.phone !== who.phone) {
    const moved = await supabaseServer().auth.admin.updateUserById(id, { email: authEmail(who.phone), email_confirm: true });
    if (moved.error) {
      // Логин и телефон в карточке не должны разойтись.
      await user.rpc("update_staff", { p_user: id, p_name: old.full_name, p_phone: old.phone });
      return { error: moved.error.code === "email_exists" ? t.errors.taken : t.errors.failed };
    }
  }
  revalidatePath("/crm", "layout");
  return { done: t.common.saved };
}

async function call(name: string, args: Record<string, unknown>): Promise<FormState> {
  const t = await dict();
  await requireAdmin();
  const { error } = await (await supabaseUser()).rpc(name, args);
  if (error) return explain(t, error);
  revalidatePath("/crm", "layout");
  return {};
}

export async function setSlots(id: string, slots: number) {
  return call("set_device_slots", { p_user: id, p_slots: slots });
}
export async function removeDevice(device: string) {
  return call("remove_device", { p_device: device });
}
export async function setRole(id: string, role: "admin" | "agent") {
  return call("set_staff_role", { p_user: id, p_role: role });
}
export async function transferOwnership(id: string) {
  return call("transfer_ownership", { p_user: id });
}

export async function dismissStaff(id: string): Promise<FormState> {
  const result = await call("dismiss_staff", { p_user: id });
  if (!result.error) return result;
  // Кнопку могли нажать в старой вкладке, когда сотрудник уже уволен.
  const { data } = await (await supabaseUser()).from("profiles").select("status").eq("id", id).maybeSingle();
  return data?.status === "dismissed" ? { error: (await dict()).errors.stale } : result;
}
export async function restoreStaff(id: string) {
  return call("restore_staff", { p_user: id });
}

/** Записи уволенного: открыть всем, закрыть обратно или передать одному агенту. */
export async function decideRecords(id: string, _: FormState, data: FormData): Promise<FormState> {
  const t = await dict();
  await requireAdmin();
  const choice = data.get("choice");
  const db = await supabaseUser();
  const { error } = choice === "transfer"
    ? await db.rpc("transfer_records", { p_user: id, p_to: text(data, "to") })
    : await db.rpc("set_records_shared", { p_user: id, p_shared: choice === "open" });
  if (error) {
    if (error.code === "42501") return { error: t.errors.forbidden };
    if (error.message === "not_dismissed") return { error: t.errors.stale };
    if (error.message === "bad_agent") return { error: t.errors.badAgent };
    return { error: error.code === "23514" ? t.errors.longNotes : t.errors.failed };
  }
  revalidatePath("/crm", "layout");
  return { done: t.staff.records.done[choice === "transfer" ? "transfer" : choice === "open" ? "open" : "close"] };
}
