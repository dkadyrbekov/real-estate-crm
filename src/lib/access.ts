import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import { supabaseUser } from "./supabase";

export type Role = "owner" | "admin" | "agent";
export type Me = { id: string; full_name: string; phone: string; role: Role; must_change_password: boolean };

/** Кто вошёл, по ответу базы. null: не вошёл, устройство удалили или доступ закрыли. */
export const currentStaff = cache(async (): Promise<Me | null> => {
  const { data, error } = await (await supabaseUser()).rpc("my_access");
  // 42501: гость, функция ему закрыта. PGRST301/303: токен истёк или испорчен.
  if (error && !["42501", "PGRST301", "PGRST303"].includes(error.code)) throw new Error(`my_access: ${error.code}`);
  return (data as Me[] | null)?.[0] ?? null;
});

export async function requireStaff(): Promise<Me> {
  const me = await currentStaff();
  if (!me) redirect("/login");
  if (me.must_change_password) redirect("/login/password");
  return me;
}

export const isAdmin = (me: Me) => me.role !== "agent";

export async function requireAdmin(): Promise<Me> {
  const me = await requireStaff();
  if (!isAdmin(me)) redirect("/crm");
  return me;
}
