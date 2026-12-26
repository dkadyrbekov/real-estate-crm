"use server";

import { redirect } from "next/navigation";
import { dict } from "@/i18n/server";
import { currentStaff } from "@/lib/access";
import { checkPassword, enter } from "@/lib/enter";
import type { FormState } from "@/lib/form-state";
import { MIN_PASSWORD } from "@/lib/password";
import { authEmail, parsePhone } from "@/lib/phone";
import { supabaseGuest, supabaseServer, supabaseUser } from "@/lib/supabase";

export async function login(_: FormState, data: FormData): Promise<FormState> {
  const t = await dict();
  const phone = parsePhone(String(data.get("phone") ?? ""));
  if (!phone) return { error: t.errors.phone };
  const result = await enter(phone, String(data.get("password") ?? ""));
  if (result === "ok") redirect("/crm");
  if (result === "denied") redirect("/login?denied=1");
  return { error: t.errors[result] };
}

/** Замена временного пароля при первом входе и смена своего в аккаунте: там нужен ещё и текущий. */
export async function changePassword(_: FormState, data: FormData): Promise<FormState> {
  const t = await dict();
  const me = await currentStaff();
  if (!me) redirect("/login");

  const password = String(data.get("password") ?? "");
  if (password.length < MIN_PASSWORD) return { error: t.errors.short };
  if (password !== String(data.get("again") ?? "")) return { error: t.errors.mismatch };
  if (me.must_change_password) {
    // Временный пароль знает администратор: оставить его нельзя.
    const same = await supabaseGuest().auth.signInWithPassword({ email: authEmail(me.phone), password });
    if (!same.error) return { error: t.errors.same };
  } else {
    const current = String(data.get("current") ?? "");
    const checked = await checkPassword(me.phone, current);
    if ("error" in checked) return { error: checked.error === "wrong" ? t.errors.current : t.errors[checked.error!] };
    if (current === password) return { error: t.errors.same };
  }

  // Через секретный ключ, чтобы не зависеть от настроек смены пароля в панели Supabase. Все входы при этом закрываются.
  const server = supabaseServer();
  const { error } = await server.auth.admin.updateUserById(me.id, { password });
  if (error) return { error: error.code === "weak_password" ? t.errors.weak : t.errors.failed };
  const marked = await server.rpc("password_changed", { p_user: me.id });
  if (marked.error) return { error: t.errors.failed };
  if ((await enter(me.phone, password)) !== "ok") redirect("/login");
  if (me.must_change_password) redirect("/crm");
  return { done: t.password.changed };
}

export async function logout() {
  await (await supabaseUser()).auth.signOut({ scope: "local" });
  redirect("/login");
}
