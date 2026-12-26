import Link from "next/link";
import { Icon, Logo } from "@/components/icons";
import { NavLink } from "@/components/nav-link";
import { dict } from "@/i18n/server";
import { isAdmin, requireStaff } from "@/lib/access";

export default async function CrmLayout({ children }: LayoutProps<"/crm">) {
  const me = await requireStaff();
  const t = await dict();
  const items = [
    { href: "/crm/objects" as const, icon: "home" as const, label: t.nav.objects },
    { href: "/crm/owners" as const, icon: "key" as const, label: t.nav.owners },
    { href: "/crm/clients" as const, icon: "user" as const, label: t.nav.clients },
    ...(isAdmin(me) ? [{ href: "/crm/staff" as const, icon: "team" as const, label: t.nav.staff }] : []),
    { href: "/crm/account" as const, icon: "gear" as const, label: t.nav.account },
  ];
  const links = items.map((item) => (
    <NavLink key={item.href} href={item.href}><Icon name={item.icon} size={22} /><span>{item.label}</span></NavLink>
  ));
  // На телефоне в нижнее меню помещаются четыре раздела. У администратора их больше, остальное за «Ещё».
  const tabs = !isAdmin(me) ? links : [...links.slice(0, 3), <NavLink key="more" href="/crm/more" also={["/crm/staff", "/crm/account"]}><Icon name="filter" size={22} /><span>{t.nav.more}</span></NavLink>];
  return (
    <div className="crm">
      <aside className="side">
        <Link href="/crm" aria-label="Kvartal" style={{ textDecoration: "none" }}><Logo /></Link>
        <nav className="nav" aria-label={t.nav.label}>{links}</nav>
        <p className="row strong" style={{ marginTop: "auto", padding: "0 10px" }}>
          <span className="ava me" aria-hidden="true">{me.full_name[0]}</span>{me.full_name}
        </p>
      </aside>
      <main className="main">{children}</main>
      <nav className="tabs" aria-label={t.nav.label}>{tabs}</nav>
    </div>
  );
}
