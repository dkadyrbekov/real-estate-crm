import Link from "next/link";
import { Icon } from "@/components/icons";
import { dict } from "@/i18n/server";
import { isAdmin, requireStaff } from "@/lib/access";

/** Разделы, которым не хватило места в нижнем меню телефона. */
export default async function MorePage() {
  const me = await requireStaff();
  const t = await dict();
  return (
    <>
      <h1>{t.nav.more}</h1>
      <nav className="menu" aria-label={t.nav.more}>
        {isAdmin(me) && <Link href="/crm/staff"><Icon name="team" />{t.nav.staff}</Link>}
        {isAdmin(me) && <Link href="/crm/staff/matches"><Icon name="key" />{t.owners.matches}</Link>}
        <Link href="/crm/account"><Icon name="gear" />{t.nav.account}</Link>
      </nav>
    </>
  );
}
