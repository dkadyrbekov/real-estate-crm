import Link from "next/link";
import type { ReactNode } from "react";
import { Icon } from "@/components/icons";
import { Avatar, Photo } from "@/components/ui";
import type { Dict } from "@/i18n";
import { money } from "@/lib/object";
import type { ObjectRow } from "@/lib/objects";
import { photoUrl } from "@/lib/photo-url";
import { summary, whereText } from "@/lib/object-text";

// Общее для страниц хозяев и клиентов.

/** Поиск обычной формой: запрос остаётся в адресе. */
export function PeopleSearch({ t, action, q, hint, keep = {} }: { t: Dict; action: string; q: string; hint: string; keep?: Record<string, string> }) {
  return (
    <form action={action} role="search">
      {Object.entries(keep).map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />)}
      <div className="row finder"><div className="search"><Icon name="search" /><input key={q} name="q" type="search" enterKeyHint="search" defaultValue={q} aria-label={t.object.search} placeholder={hint} autoComplete="off" /></div>
      <button className="btn soft">{t.object.find}</button></div>
    </form>
  );
}

export function PersonTop({ t, back, title, phone, edit }: { t: Dict; back: string; title: string; phone: string; edit: string }) {
  return (
    <div className="top who">
      <Link href={back} className="btn icon soft" aria-label={t.common.back}><Icon name="back" /></Link>
      <h1>{title}</h1>
      <a className="btn" href={`tel:${phone}`}><Icon name="phone" />{t.object.call}</a>
      <Link className="btn line" href={edit}><Icon name="edit" />{t.object.edit}</Link>
    </div>
  );
}

/** Объекты хозяина или подходящие клиенту. */
export function ObjectsTable({ t, rows, last }: { t: Dict; rows: ObjectRow[]; last: (o: ObjectRow) => ReactNode }) {
  return (
    <table className="t">
      <thead className="sr"><tr><th>{t.object.photo}</th><th>{t.object.cols.flat}</th><th>{t.object.cols.price}</th><th>{t.object.cols.status}</th></tr></thead>
      <tbody>
        {rows.map((o) => (
          <tr key={o.id}>
            <td className="pic">{o.photos[0] ? <Photo src={photoUrl(o.id, o.photos[0].id, true)} alt={t.object.photo} /> : <span className="nopic hatch" title={t.object.noPhoto} />}</td>
            <td><Link href={`/crm/objects/${o.id}`}>{summary(t, o)}{o.floor !== null && `, ${t.object.floor(o.floor, o.floors)}`}</Link><div className="muted small">{whereText(t, o)}</div></td>
            <td className="strong num">{o.deal === "rent" ? t.object.perMonth(money(o.price)) : money(o.price)}</td>
            <td>{last(o)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function AgentName({ t, agent, me }: { t: Dict; agent: { id: string; full_name: string }; me: string }) {
  return <span className="row" style={{ gap: 8 }}><Avatar name={agent.full_name} tone={agent.id === me ? "me" : ""} size={28} />{agent.full_name}{agent.id === me && `, ${t.people.you}`}</span>;
}

const PAGE = 50;
/** Сколько строк показать: ?n=100. */
export const pageSize = (n: unknown) => Math.min(Math.max(Number(n) || PAGE, PAGE), 1000);
export function More({ t, pathname, query, shown, total }: { t: Dict; pathname: string; query: Record<string, string>; shown: number; total: number }) {
  return shown < total && shown < 1000 && <Link className="btn line" scroll={false} href={{ pathname, query: { ...query, n: String(shown + PAGE) } }}>{t.object.more}</Link>;
}
