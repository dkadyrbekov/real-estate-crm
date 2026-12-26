"use server";

import type { PostgrestError } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { dict } from "@/i18n/server";
import { requireStaff } from "@/lib/access";
import type { FormState } from "@/lib/form-state";
import { CLIENT_STATUSES, parseClient, parseContact, type ClientStatus } from "@/lib/person";
import { supabaseUser } from "@/lib/supabase";

// Права проверяет база: функции вызываются под сессией сотрудника.

async function explain(error: PostgrestError, id: number | null = null): Promise<{ error: string }> {
  const t = await dict();
  if (error.message === "owner_exists") return { error: id === null ? t.people.err.exists : t.people.err.existsOther };
  return { error: error.code === "42501" ? t.errors.forbidden : t.errors.failed };
}

export async function saveOwner(id: number | null, _: FormState, form: FormData): Promise<FormState> {
  await requireStaff();
  const { data, error: wrong } = parseContact(form);
  if (wrong) return { error: (await dict()).people.err[wrong] };
  const saved = await (await supabaseUser()).rpc("save_owner", { p_id: id, p_data: data });
  if (saved.error) return explain(saved.error, id);
  revalidatePath("/crm", "layout");
  redirect(`/crm/owners/${saved.data as number}`);
}

export async function saveClient(id: number | null, _: FormState, form: FormData): Promise<FormState> {
  await requireStaff();
  const { data, error: wrong } = parseClient(form);
  if (wrong) return { error: (await dict()).people.err[wrong] };
  const saved = await (await supabaseUser()).rpc("save_client", { p_id: id, p_data: data });
  if (saved.error) return explain(saved.error);
  revalidatePath("/crm", "layout");
  redirect(`/crm/clients/${saved.data as number}`);
}

export async function setClientStatus(id: number, status: ClientStatus): Promise<{ error?: string }> {
  await requireStaff();
  if (!CLIENT_STATUSES.includes(status)) return { error: (await dict()).errors.failed };
  const { error } = await (await supabaseUser()).rpc("set_client_status", { p_id: id, p_status: status });
  if (error) return explain(error);
  revalidatePath("/crm", "layout");
  return {};
}
