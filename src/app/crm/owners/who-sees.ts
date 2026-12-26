import type { Dict } from "@/i18n";
import { isAdmin, type Me } from "@/lib/access";

/** Подпись закрытого блока. shared: у хозяина есть общедоступный объект, поэтому его видят все. */
export function whoSees(t: Dict, me: Me, shared = false): string {
  if (shared) return t.owners.sharedSees;
  return isAdmin(me) ? t.people.adminSees : t.object.private;
}
