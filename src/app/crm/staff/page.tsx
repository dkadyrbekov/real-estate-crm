import Link from "next/link";
import { Icon } from "@/components/icons";
import { currentLang, dict } from "@/i18n/server";
import { requireAdmin } from "@/lib/access";
import { formatPhone } from "@/lib/phone";
import { ownerMatches } from "@/lib/people";
import { shortDate } from "@/lib/date";
import { listStaff, staffRecords } from "@/lib/staff";
import { StaffTabs } from "./tabs";

export default async function StaffPage() {
  const me = await requireAdmin();
  const t = await dict();
  const [people, matches, records, lang] = await Promise.all([listStaff(), ownerMatches(), staffRecords(), currentLang()]);
  return (
    <>
      <div className="top"><h1>{t.staff.title}</h1><Link href="/crm/staff/new" className="btn"><Icon name="plus" />{t.staff.add}</Link></div>
      <StaffTabs t={t} matches={matches.length} current="staff" />
      <table className="t">
        <thead><tr><th>{t.common.name}</th><th>{t.staff.role}</th><th>{t.nav.objects}</th><th>{t.staff.devices}</th></tr></thead>
        <tbody>
          {people.map((p) => {
            const own = records.get(p.id);
            return (
            <tr key={p.id} className="plain">
              <td>
                <Link href={`/crm/staff/${p.id}`}>{p.full_name}</Link>{p.id === me.id && <span className="muted">, {t.staff.you}</span>}
                <div className="small muted num">{p.dismissed_at ? t.staff.dismissedOn(shortDate(p.dismissed_at, lang)) : formatPhone(p.phone)}</div>
              </td>
              <td className={p.role === "agent" ? "" : "strong"}>{t.roles[p.role]}</td>
              <td>{t.owners.objects(own?.objects ?? 0)}</td>
              {p.dismissed_at ? (
                <td>
                  <span className="st off"><Icon name="lock" size={18} />{t.staff.noAccess}</span>
                  {own && <div><Link className="btn line sm" href={`/crm/staff/${p.id}`}>{own.closed === 0 ? t.staff.records.opened : me.role === "owner" || p.role === "agent" ? t.staff.records.decide : t.staff.records.ownerDecides}</Link></div>}
                </td>
              ) : <td>
                <span className="mob">{t.staff.devices}: </span>
                {p.role === "owner" ? t.staff.unlimited : t.staff.of(p.devices.length, p.slots)}
                {p.denial && <div className="err small">{t.staff.denied}</div>}
              </td>}
            </tr>
            );
          })}
        </tbody>
      </table>
    </>
  );
}
