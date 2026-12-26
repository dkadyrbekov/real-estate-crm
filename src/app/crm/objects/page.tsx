import Link from "next/link";
import { Icon } from "@/components/icons";
import { Avatar, Closed, Facts, Photo } from "@/components/ui";
import type { Dict } from "@/i18n";
import { currentLang, dict } from "@/i18n/server";
import { requireStaff, type Me } from "@/lib/access";
import { countFilters, parseFilters, toQuery } from "@/lib/filters";
import { DEALS, money, type Deal } from "@/lib/object";
import { canEdit, getObject, listAgents, listObjects, SCOPES, type ObjectRow, type Scope } from "@/lib/objects";
import { formatPhone } from "@/lib/phone";
import { photoUrl } from "@/lib/photo-url";
import { FiltersForm } from "./filters-form";
import { agentName, district, optionText, statusText, summary, whereText } from "@/lib/object-text";

const PAGE = 50;
const MAX = 1000; // больше база за раз не отдаёт

export default async function ObjectsPage({ searchParams }: PageProps<"/crm/objects">) {
  const me = await requireStaff();
  const [t, lang, params] = [await dict(), await currentLang(), await searchParams];
  const filters = parseFilters(params);
  const scope: Scope = SCOPES.find((s) => s === params.scope) ?? "all";
  const limit = Math.min(Math.max(Number(params.n) || PAGE, PAGE), MAX);
  const [{ rows, counts }, agents] = await Promise.all([listObjects(me, filters, scope, limit), listAgents()]);
  const chosen = rows.find((o) => String(o.id) === params.sel) ?? rows[0];
  const query = toQuery(filters);
  const link = (next: Record<string, string | number>) => ({ pathname: "/crm/objects", query: { ...query, ...(scope !== "all" && { scope }), ...next } });
  // Цены продажи и аренды разные, поэтому при переключении они сбрасываются.
  const other = (deal: Deal) => ({ pathname: "/crm/objects", query: { ...toQuery(parseFilters({ ...query, deal, price_min: undefined, price_max: undefined })), ...(scope !== "all" && { scope }) } });
  const filtered = countFilters(filters) > 0 || filters.q !== "";
  return (
    <>
      <div className="top"><h1>{t.object.title}</h1><Link href={`/crm/objects/new?deal=${filters.deal}`} className="btn"><Icon name="plus" />{t.object.add}</Link></div>
      <div className="row wrap between">
        <div className="chips">
          {SCOPES.map((s) => <Link key={s} href={link({ scope: s })} className="chip" aria-current={s === scope ? "page" : undefined}>{t.object.scope[s]}, {counts[s]}</Link>)}
        </div>
        <div className="seg">
          {DEALS.map((d) => <Link key={d} href={other(d)} aria-current={d === filters.deal ? "page" : undefined}>{t.object.deal[d]}</Link>)}
        </div>
      </div>
      <FiltersForm key={JSON.stringify([query, scope])} lang={lang} filters={filters} scope={scope} agents={agents.map((a) => ({ id: a.id, full_name: agentName(t, a) }))} />
      {rows.length === 0 && <p className="muted">{filtered ? t.object.nothing : t.object.empty}</p>}
      {chosen && (
        <div className="withpanel">
          <div className="stack">
            <Table me={me} t={t} rows={rows} chosen={chosen.id} select={(id) => link({ sel: id, ...(limit > PAGE && { n: limit }) })} />
            {counts[scope] > rows.length && limit < MAX && <Link href={link({ n: limit + PAGE, ...(params.sel && { sel: chosen.id }) })} scroll={false} className="btn line">{t.object.more}</Link>}
          </div>
          <Preview me={me} t={t} row={chosen} />
        </div>
      )}
    </>
  );
}

function Table({ me, t, rows, chosen, select }: { me: Me; t: Dict; rows: ObjectRow[]; chosen: number; select: (id: number) => { pathname: string; query: Record<string, string | number | string[]> } }) {
  const { cols } = t.object;
  return (
    <table className="t">
      <thead><tr><th aria-label={t.object.photo} /><th>{cols.flat}</th><th>{cols.price}</th><th>{cols.floor}</th><th>{cols.status}</th><th>{cols.agent}</th></tr></thead>
      <tbody>
        {rows.map((o) => {
          const open = canEdit(me, o);
          return (
            <tr key={o.id} className={o.id === chosen ? "sel" : ""}>
              <td className="pic">{o.photos[0] ? <Photo src={photoUrl(o.id, o.photos[0].id, true)} alt={t.object.photo} /> : <span className="nopic hatch" title={t.object.noPhoto} />}</td>
              <td>
                <Link className="tocard" href={`/crm/objects/${o.id}`}>{summary(t, o)}</Link>
                <Link className="topanel" href={select(o.id)} scroll={false} aria-current={o.id === chosen ? "true" : undefined}>{summary(t, o)}</Link>
                <div className="muted small">{whereText(t, o)}</div>
              </td>
              <td className="strong num">{money(o.price)}</td>
              <td className="only-desk num">{o.floor !== null && t.object.floor(o.floor, o.floors)}</td>
              <td className={o.status === "active" ? "only-desk" : ""}>{statusText(t, o)}</td>
              <td>
                <span className="row" style={{ gap: 8 }}>
                  <Avatar name={o.agent.full_name} tone={o.agent_id === me.id ? "me" : o.is_shared ? "all" : ""} size={28} />
                  <span className="grow">{agentName(t, o.agent)}</span>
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

/** Выбранный объект рядом со списком, только на широком экране. */
async function Preview({ me, t, row }: { me: Me; t: Dict; row: ObjectRow }) {
  const found = await getObject(String(row.id));
  if (!found) return null;
  const { object: o, closed: c } = found;
  const { f } = t.object;
  const gone = o.agent.status === "dismissed";
  const owner = c && ([c.owner_first_name, c.owner_last_name].filter(Boolean).join(" ") || t.object.noName);
  return (
    <section className="preview" aria-label={t.object.number(o.id)}>
      {o.photos[0] && <Photo src={photoUrl(o.id, o.photos[0].id)} alt={t.object.photo} className="cut" />}
      <div>
        <p className="price" style={{ fontSize: 30 }}>{o.deal === "rent" ? t.object.perMonth(money(o.price)) : money(o.price)}</p>
        <p className="strong">{summary(t, o)}{o.floor !== null && `, ${t.object.floor(o.floor, o.floors)}`}</p>
      </div>
      <Facts rows={[
        [t.object.statusLabel, statusText(t, o)],
        [f.district, district(t, o.district)], [f.landmark.replace(/,.*/, ""), o.landmark],
        [f.housing_class, optionText(t, "housing_class", o.housing_class)], [f.renovation, optionText(t, "renovation", o.renovation)],
        ...(c ? [
          [[f.house, f.entrance.toLowerCase(), f.flat.toLowerCase()].join(", "), [c.house, c.entrance, c.flat].map((x) => x ?? "–").join(", ")],
          [t.object.owner, c.owner_phone && <>{owner}<br /><a href={`tel:${c.owner_phone}`} className="num">{formatPhone(c.owner_phone)}</a></>],
          [f.final_price.replace(/,.*/, ""), c.final_price !== null && o.deal === "sale" && money(c.final_price)],
        ] as [string, React.ReactNode][] : []),
      ]} />
      {!c && <Closed items={o.deal === "sale" ? t.object.hidden : t.object.hiddenRent} label={t.object.closedWord} />}
      {o.agent_id !== me.id && (
        <div className="row"><Avatar name={o.agent.full_name} size={44} /><div><p className="strong">{gone ? t.object.gone(o.agent.full_name) : t.object.leads(o.agent.full_name)}</p><p className="muted num">{!gone ? formatPhone(o.agent.phone) : !c && t.object.goneHelp}</p></div></div>
      )}
      <div className="row">
        <Link className="btn grow" href={`/crm/objects/${o.id}`}>{t.object.openCard}</Link>
        {o.agent_id !== me.id && !gone && <a className="btn icon soft" href={`tel:${o.agent.phone}`} aria-label={t.object.call}><Icon name="phone" /></a>}
      </div>
    </section>
  );
}
