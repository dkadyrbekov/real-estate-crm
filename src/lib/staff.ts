import "server-only";
import type { Role } from "./access";
import { supabaseUser } from "./supabase";

export type Device = { id: string; label: string; first_login_at: string; last_seen_at: string };
export type Staff = {
  id: string; full_name: string; phone: string; role: Role;
  slots: number; temporary: boolean; devices: Device[];
  /** Последний отказ во входе, если после него ничего не меняли в устройствах и прошло не больше недели. */
  denial: { label: string; created_at: string } | null;
};

const ORDER: Role[] = ["owner", "admin", "agent"];
const WEEK = 7 * 24 * 60 * 60 * 1000;

/** Сотрудники агентства с устройствами. Их единицы и десятки, поэтому одним запросом. */
export async function listStaff(id?: string): Promise<Staff[]> {
  let query = (await supabaseUser())
    .from("profiles")
    .select("id, full_name, phone, role, staff_access(device_slots, must_change_password), devices(id, label, first_login_at, last_seen_at), login_denials(label, created_at)")
    .eq("status", "active")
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
    .sort((a, b) => ORDER.indexOf(a.role) - ORDER.indexOf(b.role));
}

type Row = Omit<Staff, "slots" | "temporary" | "denial"> & {
  staff_access: { device_slots: number; must_change_password: boolean };
  login_denials: { label: string; created_at: string }[];
};
