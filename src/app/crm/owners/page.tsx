import Link from "next/link";
import { Icon } from "@/components/icons";
import { currentLang, dict } from "@/i18n/server";
import { isAdmin, requireStaff } from "@/lib/access";
import { shortDate } from "@/lib/date";
import { listOwners } from "@/lib/people";
import { clean, fullName } from "@/lib/person";
import { agentName } from "@/lib/object-text";
import { formatPhone } from "@/lib/phone";
import { More, pageSize, PeopleSearch } from "../people-parts";

export default async function OwnersPage({ searchParams }: PageProps<"/crm/owners">) {
  const me = await requireStaff();
  const [t, lang, params] = [await dict(), await currentLang(), await searchParams];
  const q = clean(params.q).slice(0, 100);
  const { rows, total } = await listOwners(q, pageSize(params.n));
  return (
    <>
      <div className="top"><h1>{t.nav.owners}</h1><Link href="/crm/owners/new" className="btn"><Icon name="plus" />{t.object.add}</Link></div>
      <p className="row muted"><Icon name="lock" />{isAdmin(me) ? t.owners.adminLead : t.owners.lead}</p>
      <PeopleSearch t={t} action="/crm/owners" q={q} hint={t.people.searchHint} />
      {rows.length === 0 && <p className="muted">{q ? t.people.nothing : t.owners.empty}</p>}
      {rows.length > 0 && (
        <table className="t people">
          <thead><tr><th>{t.object.owner}</th><th>{t.common.phone}</th><th>{t.nav.objects}</th><th>{t.people.changed}</th></tr></thead>
          <tbody>
            {rows.map((o) => (
              <tr key={o.id} className="plain">
                <td>
                  <Link href={`/crm/owners/${o.id}`}>{fullName(o) || t.object.noName}</Link>
                  {o.agent_id !== me.id && <div className="small">{t.object.filters.agent}: {agentName(t, o.agent)}</div>}
                  {o.note && <div className="muted small cutline">{o.note}</div>}
                </td>
                <td className="num">{formatPhone(o.phone)}</td>
                <td>{[o.sale && t.owners.sale(o.sale), o.rent && t.owners.rent(o.rent)].filter(Boolean).join(", ") || (o.all ? t.owners.inactive(o.all) : t.owners.noObjects)}</td>
                <td>{shortDate(o.updated_at, lang)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <More t={t} pathname="/crm/owners" query={q ? { q } : {}} shown={rows.length} total={total} />
    </>
  );
}
