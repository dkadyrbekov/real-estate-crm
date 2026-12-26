import { redirect } from "next/navigation";
import { isAdmin, requireStaff } from "@/lib/access";

/** Пока нет раздела объектов, вход ведёт в то, что уже работает. */
export default async function CrmPage() {
  redirect(isAdmin(await requireStaff()) ? "/crm/staff" : "/crm/account");
}
