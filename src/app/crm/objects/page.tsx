import Link from "next/link";
import { Icon } from "@/components/icons";
import { Avatar, Photo } from "@/components/ui";
import type { Dict } from "@/i18n";
import { dict } from "@/i18n/server";
import { requireStaff, type Me } from "@/lib/access";
import { DEALS, money, type Deal } from "@/lib/object";
import { canEdit, listObjects, SCOPES, type ObjectRow, type Scope } from "@/lib/objects";
import { photoUrl } from "@/lib/photo-url";
import { statusText, summary, whereText } from "./texts";

const PAGE = 50;

export default async function ObjectsPage({ searchParams }: PageProps<"/crm/objects">) {
  const me = await requireStaff();
  const t = await dict();
  const query = await searchParams;
  const deal: Deal = query.deal === "rent" ? "rent" : "sale";
  const scope: Scope = SCOPES.find((s) => s === query.scope) ?? "all";
  const limit = Math.min(Math.max(Number(query.n) || PAGE, PAGE), 1000);
  const { rows, counts } = await listObjects(me, deal, scope, limit);
  const link = (next: { deal?: Deal; scope?: Scope; n?: number }) => ({ pathname: "/crm/objects", query: { deal, scope, ...next } });
  return (
    <>
      <div className="top"><h1>{t.object.title}</h1><Link href={`/crm/objects/new?deal=${deal}`} className="btn"><Icon name="plus" />{t.object.add}</Link></div>
      <div className="row wrap between">
        <div className="chips">
          {SCOPES.map((s) => <Link key={s} href={link({ scope: s })} className="chip" aria-current={s === scope ? "page" : undefined}>{t.object.scope[s]}, {counts[s]}</Link>)}
        </div>
        <div className="seg">
          {DEALS.map((d) => <Link key={d} href={link({ deal: d })} aria-current={d === deal ? "page" : undefined}>{t.object.deal[d]}</Link>)}
        </div>
      </div>
      {rows.length === 0 ? <p className="muted">{scope === "mine" || counts.all === 0 ? t.object.emptyMine : t.object.empty}</p> : <Table me={me} t={t} rows={rows} />}
      {counts[scope] > rows.length && <Link href={link({ n: limit + PAGE })} scroll={false} className="btn line">{t.object.more}</Link>}
    </>
  );
}

function Table({ me, t, rows }: { me: Me; t: Dict; rows: ObjectRow[] }) {
  const { cols } = t.object;
  return (
    <table className="t">
      <thead><tr><th aria-label={t.object.photo} /><th>{cols.flat}</th><th>{cols.price}</th><th>{cols.floor}</th><th>{cols.status}</th><th>{cols.agent}</th></tr></thead>
      <tbody>
        {rows.map((o) => {
          const open = canEdit(me, o);
          return (
            <tr key={o.id}>
              <td className="pic">{o.photos[0] ? <Photo src={photoUrl(o.id, o.photos[0].id, true)} alt={t.object.photo} /> : <span className="nopic hatch" title={t.object.noPhoto} />}</td>
              <td><Link href={`/crm/objects/${o.id}`}>{summary(t, o)}</Link><div className="muted small">{whereText(t, o)}</div></td>
              <td className="strong num">{money(o.price)}</td>
              <td className="only-desk num">{o.floor !== null && t.object.floor(o.floor, o.floors)}</td>
              <td className={o.status === "active" ? "only-desk" : ""}>{statusText(t, o)}</td>
              <td>
                <span className="row" style={{ gap: 8 }}>
                  <Avatar name={o.agent.full_name} tone={o.agent_id === me.id ? "me" : o.is_shared ? "all" : ""} size={28} />
                  <span className="grow">{o.agent.full_name}</span>
                  <span className={`st ${open ? "on" : "off"}`} title={open ? t.object.open : t.object.locked}>
                    <Icon name={open ? "open" : "lock"} size={18} /><span className="sr">{open ? t.object.open : t.object.locked}</span>
                  </span>
                </span>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
