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
    ...(isAdmin(me) ? [{ href: "/crm/staff" as const, icon: "team" as const, label: t.nav.staff }] : []),
    { href: "/crm/account" as const, icon: "user" as const, label: t.nav.account },
  ];
  const links = items.map((item) => (
    <NavLink key={item.href} href={item.href}><Icon name={item.icon} size={22} /><span>{item.label}</span></NavLink>
  ));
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
      <nav className="tabs" aria-label={t.nav.label}>{links}</nav>
    </div>
  );
}
