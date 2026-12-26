import Link from "next/link";
import { Icon } from "@/components/icons";
import { dict } from "@/i18n/server";
import { requireAdmin } from "@/lib/access";
import { formatPhone } from "@/lib/phone";
import { ownerMatches } from "@/lib/people";
import { listStaff } from "@/lib/staff";
import { StaffTabs } from "./tabs";

export default async function StaffPage() {
  const me = await requireAdmin();
  const t = await dict();
  const [people, matches] = await Promise.all([listStaff(), ownerMatches()]);
  return (
    <>
      <div className="top"><h1>{t.staff.title}</h1><Link href="/crm/staff/new" className="btn"><Icon name="plus" />{t.staff.add}</Link></div>
      <StaffTabs t={t} matches={matches.length} current="staff" />
      <table className="t">
        <thead><tr><th>{t.common.name}</th><th>{t.staff.role}</th><th>{t.staff.devices}</th></tr></thead>
        <tbody>
          {people.map((p) => (
            <tr key={p.id} className="plain">
              <td>
                <Link href={`/crm/staff/${p.id}`}>{p.full_name}</Link>{p.id === me.id && <span className="muted">, {t.staff.you}</span>}
                <div className="small muted num">{formatPhone(p.phone)}</div>
              </td>
              <td className={p.role === "agent" ? "" : "strong"}>{t.roles[p.role]}</td>
              <td>
                <span className="mob">{t.staff.devices}: </span>
                {p.role === "owner" ? t.staff.unlimited : t.staff.of(p.devices.length, p.slots)}
                {p.denial && <div className="err small">{t.staff.denied}</div>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
