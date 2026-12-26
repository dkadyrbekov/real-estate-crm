import { notFound } from "next/navigation";
import { Icon } from "@/components/icons";
import { Facts, Private } from "@/components/ui";
import { currentLang, dict } from "@/i18n/server";
import { requireStaff } from "@/lib/access";
import { shortDate } from "@/lib/date";
import { clientObjects, getClient } from "@/lib/people";
import { fullName } from "@/lib/person";
import { formatPhone } from "@/lib/phone";
import { agentName, summary } from "@/lib/object-text";
import { shareLink } from "@/lib/share";
import { siteUrl } from "@/lib/site-url";
import { whoSees } from "../../owners/who-sees";
import { AgentName, More, ObjectsTable, pageSize, PersonTop } from "../../people-parts";
import { wishes } from "../texts";
import { ClientStatusSelect } from "./status";

export default async function ClientPage({ params, searchParams }: PageProps<"/crm/clients/[id]">) {
  const me = await requireStaff();
  const t = await dict();
  const client = await getClient((await params).id);
  if (!client) notFound();
  const { rows, total } = await clientObjects(client.id, pageSize((await searchParams).n));
  const [lang, site] = [await currentLang(), await siteUrl()];
  return (
    <>
      <PersonTop t={t} back="/crm/clients" title={fullName(client) || t.object.noName} phone={client.phone} edit={`/crm/clients/${client.id}/edit`} />
      <div className="two">
        <div className="stack" style={{ gap: 16 }}>
          <h2>{total ? t.clients.fitTitle(total) : t.clients.noFit}</h2>
          <p>{total ? t.clients.fitLead : t.clients.noFitLead}</p>
          {total > 0 && (
            <ObjectsTable t={t} rows={rows} last={(o) => (
              <span className="row between wrap">
                <AgentName t={t} agent={o.agent} me={me.id} />
                <a className="btn soft sm" target="_blank" rel="noreferrer" href={shareLink(t, o, site, client.phone)} aria-label={`${t.object.send}: ${summary(t, o)}`}><Icon name="send" />{t.object.sendShort}</a>
                {o.agent.status === "dismissed" ? <span className="muted small">{o.is_shared ? t.object.open : t.object.goneShort}</span> : o.agent_id !== me.id && <a className="btn line sm" href={`tel:${o.agent.phone}`} aria-label={`${t.object.call}: ${o.agent.full_name}`}><Icon name="phone" /><span className="num">{formatPhone(o.agent.phone)}</span></a>}
              </span>
            )} />
          )}
          <More t={t} pathname={`/crm/clients/${client.id}`} query={{}} shown={rows.length} total={total} />
        </div>
        <aside className="stack" style={{ gap: 18 }}>
          <ClientStatusSelect id={client.id} status={client.status} label={t.object.statusLabel} names={t.clients.status} />
          <Facts rows={wishes(t, client)} />
          <Private label={whoSees(t, me, client)}>
            <Facts rows={[
              [t.owners.main, <a key="1" className="num" href={`tel:${client.phone}`}>{formatPhone(client.phone)}</a>],
              [t.owners.second, client.phone2 && <a key="2" className="num" href={`tel:${client.phone2}`}>{formatPhone(client.phone2)}</a>],
              [t.object.filters.agent, client.agent_id !== me.id && agentName(t, client.agent)],
              [t.people.added, shortDate(client.created_at, lang)],
            ]} />
            {client.note && <p style={{ whiteSpace: "pre-line" }}>{client.note}</p>}
          </Private>
        </aside>
      </div>
    </>
  );
}
