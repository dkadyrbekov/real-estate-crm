import Link from "next/link";
import { Icon } from "@/components/icons";
import { dict } from "@/i18n/server";
import { isAdmin, requireStaff } from "@/lib/access";
import { listClients } from "@/lib/people";
import { clean, CLIENT_STATUSES, fullName } from "@/lib/person";
import { agentName } from "@/lib/object-text";
import { formatPhone } from "@/lib/phone";
import { More, pageSize, PeopleSearch } from "../people-parts";
import { budgetText, roomsText } from "./texts";

export default async function ClientsPage({ searchParams }: PageProps<"/crm/clients">) {
  const me = await requireStaff();
  const [t, params] = [await dict(), await searchParams];
  const q = clean(params.q).slice(0, 100);
  const status = CLIENT_STATUSES.find((s) => s === params.status) ?? "looking";
  const { rows, counts } = await listClients(q, status, pageSize(params.n));
  const query = { ...(q && { q }), ...(status !== "looking" && { status }) };
  return (
    <>
      <div className="top"><h1>{t.nav.clients}</h1><Link href="/crm/clients/new" className="btn"><Icon name="plus" />{t.object.add}</Link></div>
      <p className="row muted"><Icon name="lock" />{isAdmin(me) ? t.people.adminLead : t.people.lead}</p>
      <div className="chips">
        {CLIENT_STATUSES.map((s) => <Link key={s} className="chip" href={{ pathname: "/crm/clients", query: { ...(q && { q }), status: s } }} aria-current={s === status ? "page" : undefined}>{t.clients.tabs[s]}, {counts[s]}</Link>)}
      </div>
      <PeopleSearch t={t} action="/crm/clients" q={q} hint={t.people.searchHint} keep={{ status }} />
      {rows.length === 0 && <p className="muted">{q ? t.people.nothing : status === "looking" ? t.clients.empty : t.object.empty}</p>}
      {rows.length > 0 && (
        <table className="t people">
          <thead><tr><th>{t.clients.client}</th><th>{t.clients.wants}</th><th>{t.clients.budget}</th><th>{t.clients.fits}</th></tr></thead>
          <tbody>
            {rows.map((c) => {
              const rooms = roomsText(t, c);
              return (
                <tr key={c.id} className="plain">
                  <td>
                    <Link href={`/crm/clients/${c.id}`}>{fullName(c) || t.object.noName}</Link>
                    <div className="muted small num">{formatPhone(c.phone)}</div>
                    {c.agent_id !== me.id && <div className="small">{t.object.filters.agent}: {agentName(t, c.agent)}</div>}
                  </td>
                  <td>{t.clients.deal[c.deal]}{rooms && `, ${t.clients.rooms(rooms)}`}</td>
                  <td>{budgetText(t, c) || t.clients.anyBudget}</td>
                  <td className={c.fits ? "" : "muted"}>{c.fits ? <span className="st on">{t.clients.fit(c.fits)}</span> : t.clients.noFit}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      <More t={t} pathname="/crm/clients" query={query} shown={rows.length} total={counts[status]} />
    </>
  );
}
