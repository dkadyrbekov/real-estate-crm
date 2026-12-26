"use server";

import { redirect } from "next/navigation";
import { dict } from "@/i18n/server";
import { enter, sha256 } from "@/lib/enter";
import type { FormState } from "@/lib/form-state";
import { MIN_PASSWORD } from "@/lib/password";
import { authEmail, parsePhone } from "@/lib/phone";
import { supabaseServer } from "@/lib/supabase";

export async function createOwner(_: FormState, data: FormData): Promise<FormState> {
  const t = await dict();
  const name = String(data.get("name") ?? "").trim();
  const phone = parsePhone(String(data.get("phone") ?? ""));
  const password = String(data.get("password") ?? "");
  if (name.length < 2 || name.length > 80) return { error: t.errors.name };
  if (!phone) return { error: t.errors.phone };
  if (password.length < MIN_PASSWORD) return { error: t.errors.short };
  if (password !== String(data.get("again") ?? "")) return { error: t.errors.mismatch };

  const server = supabaseServer();
  const token = sha256(String(data.get("token") ?? ""));
  const open = await server.rpc("owner_setup_open", { p_token_hash: token });
  if (open.error) return { error: t.errors.failed };
  if (!open.data) return { error: t.errors.setup };

  const created = await server.auth.admin.createUser({ email: authEmail(phone), password, email_confirm: true });
  if (created.error) return { error: created.error.code === "weak_password" ? t.errors.weak : t.errors.failed };
  const saved = await server.rpc("create_owner", { p_token_hash: token, p_user: created.data.user.id, p_name: name, p_phone: phone });
  if (saved.error) {
    await server.auth.admin.deleteUser(created.data.user.id);
    return { error: t.errors.setup };
  }
  redirect((await enter(phone, password)) === "ok" ? "/crm" : "/login");
}
