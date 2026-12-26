import type { Dict } from "@/i18n";
import { isAdmin, type Me } from "@/lib/access";

/** Подпись закрытого блока хозяина или клиента. byObject: у хозяина есть общедоступный объект, поэтому его видят все. */
export function whoSees(t: Dict, me: Me, person?: { is_shared: boolean }, byObject = false): string {
  if (person?.is_shared) return t.people.sharedSees;
  if (byObject) return t.owners.sharedSees;
  return isAdmin(me) ? t.people.adminSees : t.object.private;
}
