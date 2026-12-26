import "server-only";
import type { Role } from "./access";
import { supabaseUser } from "./supabase";

export type Device = { id: string; label: string; first_login_at: string; last_seen_at: string };
export type Staff = {
  id: string; full_name: string; phone: string; role: Role;
  dismissed_at: string | null;
  slots: number; temporary: boolean; devices: Device[];
  /** Последний отказ во входе, если после него ничего не меняли в устройствах и прошло не больше недели. */
  denial: { label: string; created_at: string } | null;
};

const ORDER: Role[] = ["owner", "admin", "agent"];
const WEEK = 7 * 24 * 60 * 60 * 1000;

/** Сотрудники агентства с устройствами, уволенные в конце. Их единицы и десятки, поэтому одним запросом. */
export async function listStaff(id?: string): Promise<Staff[]> {
  let query = (await supabaseUser())
    .from("profiles")
    .select("id, full_name, phone, role, dismissed_at, staff_access(device_slots, must_change_password), devices(id, label, first_login_at, last_seen_at), login_denials(label, created_at)")
    .order("full_name")
    .order("first_login_at", { referencedTable: "devices" })
    .order("created_at", { referencedTable: "login_denials", ascending: false })
    .limit(1, { referencedTable: "login_denials" });
  if (id) query = query.eq("id", id);
  const { data, error } = await query;
  if (error) throw new Error(`Сотрудники: ${error.code}`);

  const since = new Date(Date.now() - WEEK).toISOString();
  return (data as unknown as Row[])
    .map(({ staff_access, login_denials, ...p }) => {
      const denial = login_denials[0];
      const slots = staff_access.device_slots;
      // Место появилось или занято позже отказа: вопрос решён.
      const open = denial && denial.created_at > since && p.devices.length >= slots && p.devices.every((d) => d.first_login_at < denial.created_at);
      return { ...p, slots, temporary: staff_access.must_change_password, denial: open ? denial : null };
    })
    .sort((a, b) => Number(a.dismissed_at !== null) - Number(b.dismissed_at !== null) || ORDER.indexOf(a.role) - ORDER.indexOf(b.role));
}

export type Records = { agent_id: string; objects: number; owners: number; clients: number; closed: number };

/** Сколько записей у каждого сотрудника. closed: сколько из них другие агенты не видят. */
export async function staffRecords(): Promise<Map<string, Records>> {
  const { data, error } = await (await supabaseUser()).rpc("staff_records");
  if (error) throw new Error(`Записи сотрудников: ${error.code}`);
  return new Map((data as Records[]).map((r) => [r.agent_id, r]));
}

/** Кому можно передать записи: все, кто работает. */
export async function activeStaff(): Promise<{ id: string; full_name: string }[]> {
  const { data, error } = await (await supabaseUser()).from("profiles").select("id, full_name").eq("status", "active").order("full_name");
  if (error) throw new Error(`Сотрудники: ${error.code}`);
  return data;
}

type Row = Omit<Staff, "slots" | "temporary" | "denial"> & {
  staff_access: { device_slots: number; must_change_password: boolean };
  login_denials: { label: string; created_at: string }[];
};
