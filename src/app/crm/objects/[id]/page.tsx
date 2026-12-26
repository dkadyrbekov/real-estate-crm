import Link from "next/link";
import { notFound } from "next/navigation";
import { Confirm, Form } from "@/components/form";
import { Icon } from "@/components/icons";
import { Avatar, Closed, Facts, Note, Private, Section } from "@/components/ui";
import { Videos } from "@/components/videos";
import { ObjectParams } from "@/components/object-params";
import type { Dict } from "@/i18n";
import type { Lang } from "@/i18n";
import { currentLang, dict } from "@/i18n/server";
import { isAdmin, requireStaff } from "@/lib/access";
import { linkName, type Extra } from "@/lib/extras";
import { money } from "@/lib/object";
import { shortDate, shortTime } from "@/lib/date";
import { activeStaff } from "@/lib/staff";
import { changeText, type Change } from "@/lib/history";
import { getObject, historyOf, type Closed as ClosedData, type ObjectFull } from "@/lib/objects";
import { formatPhone } from "@/lib/phone";
import { photoUrl } from "@/lib/photo-url";
import { shareLink } from "@/lib/share";
import { siteUrl } from "@/lib/site-url";
import { deleteObject, setAgent, setShared } from "../actions";
import { statusText, summary, tagsOf } from "@/lib/object-text";
import { BackLink } from "@/components/back-link";
import { Gallery } from "@/components/gallery";
import { StatusSelect } from "./status-select";

export default async function ObjectPage({ params }: PageProps<"/crm/objects/[id]">) {
  const me = await requireStaff();
  const t = await dict();
  const found = await getObject((await params).id);
  if (!found) notFound();
  const { object: o, closed, extras } = found;
  const videos = extras.filter((x) => x.kind === "video");
  const papers = extras.filter((x) => x.kind !== "video");
  const closedTo = o.is_shared ? t.object.privateShared : o.agent_id === me.id && !isAdmin(me) ? t.object.private : t.object.privateAdmin;
  const mine = o.agent_id === me.id;
  const other = o.deal === "sale" ? "rent" : "sale";
  const [lang, site] = [await currentLang(), await siteUrl()];
  const date = (iso: string) => shortDate(iso, lang);
  const [added, changed] = [date(o.created_at), date(o.updated_at)];
  const tags = tagsOf(t, o);
  const gone = o.agent.status === "dismissed";
  const [history, agents] = await Promise.all([closed ? historyOf(o.id) : [], isAdmin(me) ? activeStaff() : []]);
  const head = (
    <div className="stack" style={{ gap: 4 }}>
      <p className="price" style={{ fontSize: 34 }}>{o.deal === "rent" ? t.object.perMonth(money(o.price)) : money(o.price)}</p>
      <p className="strong" style={{ fontSize: 18 }}>{summary(t, o)}{o.floor !== null && `, ${t.object.floor(o.floor, o.floors)}`}</p>
      {!closed && <p>{t.object.statusLabel}: <strong>{statusText(t, o)}</strong></p>}
      <p className="muted">{o.deal === "sale" && o.area && `${t.object.perMeter(money(o.price / o.area))}. `}{t.object.added(added)}{changed !== added && `, ${t.object.changed(changed)}`}</p>
    </div>
  );
  return (
    <>
      <div className="top">
        <BackLink catalog="/crm/objects" deal={o.deal} label={t.common.back} />
        <h1>{t.object.number(o.id)}</h1>
        {closed && <Link href={`/crm/objects/${o.id}/edit`} className="btn"><Icon name="edit" />{t.object.edit}</Link>}
      </div>
      <div className="two objv">
        <div className="stack omain" style={{ gap: 24 }}>
          <Gallery photos={o.photos.map((p) => ({ id: p.id, full: photoUrl(o.id, p.id), small: photoUrl(o.id, p.id, true) }))} alt={t.object.photo} empty={t.object.noPhoto} texts={t.object.gallery} />
          <div className="only-phone ohead">{head}</div>
          {videos.length > 0 && <Section title={t.object.extras.videos}><Videos object={o.id} items={videos} label={t.object.extras.kind.video} /></Section>}
          <ObjectParams t={t} o={o} />
          {(o.description || tags.length > 0) && (
            <Section title={t.object.form.text}>
              {o.description && <p style={{ whiteSpace: "pre-line", maxWidth: "70ch" }}>{o.description}</p>}
              {tags.length > 0 && <ul className="tags">{tags.map((x) => <li key={x}>{x}</li>)}</ul>}
            </Section>
          )}
          {closed && <Section title={t.object.extras.papers}><Private label={closedTo}>{papers.length > 0 && <Papers t={t} object={o.id} items={papers} />}<div><Link className="btn line sm" href={`/crm/objects/${o.id}/edit#papers`}><Icon name="plus" />{t.object.form.photoAdd}</Link></div></Private></Section>}
          {history.length > 0 && <Section title={t.object.history.title}><History t={t} lang={lang} o={o} me={me.id} rows={history} /></Section>}
        </div>
        <aside className="stack" style={{ gap: 18 }}>
          <div className="only-desk">{head}</div>
          {o.is_shared && <Note icon="open" tone="ok"><p className="strong">{t.object.sharedTitle}</p><p>{gone ? t.object.sharedGone : t.object.sharedText(o.agent.full_name)}</p></Note>}
          {closed ? (
            <Private label={closedTo}><Secret t={t} o={o} closed={closed} /></Private>
          ) : (
            <Closed items={o.deal === "sale" ? t.object.hidden : t.object.hiddenRent} label={t.object.closedWord} />
          )}
          {!mine && (
            <div className="stack" style={{ background: "var(--sky-soft)", padding: 16 }}>
              <div className="row">
                <Avatar name={o.agent.full_name} size={44} />
                <div><p className="strong">{gone ? t.object.gone(o.agent.full_name) : t.object.leads(o.agent.full_name)}</p>{!gone && <p className="muted num">{formatPhone(o.agent.phone)}</p>}</div>
              </div>
              {!closed && (gone || o.status === "active") && <p>{gone ? t.object.goneHelp : t.object.leadsHelp}</p>}
              {!gone && <a className="btn" href={`tel:${o.agent.phone}`}><Icon name="phone" />{t.object.call}</a>}
            </div>
          )}
          {closed && <StatusSelect key={o.status} id={o.id} status={o.status} label={t.object.statusLabel} names={{ ...t.object.status, closed: t.object.status.closed[o.deal] }} />}
          {o.status === "active" && (
            <div className="stack" style={{ gap: 8 }}>
              <a className="btn soft" target="_blank" rel="noreferrer" href={shareLink(t, o, site)}><Icon name="send" />{t.object.send}</a>
              <Link className="small" href={`/flats/${o.id}`} target="_blank">{t.object.onSite}</Link>
            </div>
          )}
          {closed && <Link className="btn soft" href={`/crm/objects/new?copy=${o.id}`}><Icon name="copy" />{other === "rent" ? t.object.makeRent : t.object.makeSale}</Link>}
          {isAdmin(me) && (
            <Confirm open={o.is_shared ? t.object.unshare : t.object.share} ask={o.is_shared ? t.object.unshareAsk : t.object.shareAsk} cancel={t.common.cancel}>
              <Form action={setShared.bind(null, o.id, !o.is_shared)} submit={o.is_shared ? t.object.unshare : t.object.share} />
            </Confirm>
          )}
          {isAdmin(me) && (
            <>
              <Confirm key={o.agent_id} open={t.object.manage.agent} ask={t.object.manage.agentAsk} cancel={t.common.cancel}>
                <Form action={setAgent.bind(null, o.id)} submit={t.object.manage.agent}>
                  <label className="f">
                    <span>{t.object.manage.agentNew}</span>
                    <select name="agent" required defaultValue="">
                      <option value="" disabled>{t.staff.records.pick}</option>
                      {agents.filter((a) => a.id !== o.agent_id).map((a) => <option key={a.id} value={a.id}>{a.full_name}</option>)}
                    </select>
                  </label>
                </Form>
              </Confirm>
              <Confirm open={t.object.manage.remove} ask={t.object.manage.removeAsk} cancel={t.common.cancel}>
                <Form action={deleteObject.bind(null, o.id)} submit={t.object.manage.remove} />
              </Confirm>
            </>
          )}
        </aside>
      </div>
    </>
  );
}

/** Пять последних изменений, остальные по кнопке. */
function History({ t, lang, o, me, rows }: { t: Dict; lang: Lang; o: ObjectFull; me: string; rows: Change[] }) {
  const list = (part: Change[]) => (
    <dl className="dl hist">
      {part.map((h) => (
        <div key={h.id}>
          <dt>{changeText(t, o.deal, h)}{h.actor_name && <span className="muted small">{h.actor_id === me ? t.object.history.you : h.actor_name}</span>}</dt>
          <dd>{shortTime(h.created_at, lang)}</dd>
        </div>
      ))}
    </dl>
  );
  return (
    <>
      {list(rows.slice(0, 5))}
      {rows.length > 5 && <details><summary className="btn line sm">{t.object.history.more(rows.length - 5)}</summary>{list(rows.slice(5))}</details>}
    </>
  );
}

function Papers({ t, object, items }: { t: Dict; object: number; items: Extra[] }) {
  return (
    <ul className="files stack" style={{ gap: 4 }}>
      {items.map((x) => (
        <li key={x.id}>
          <a className="row" target="_blank" rel="noreferrer" href={x.url ?? `/crm/objects/${object}/files/${x.id}`}>
            <Icon name={x.kind === "link" ? "link" : "doc"} /><span>{x.name ?? (x.url ? linkName(x.url) : t.object.extras.kind.document)}</span>
          </a>
        </li>
      ))}
    </ul>
  );
}

function Secret({ t, o, closed: c }: { t: Dict; o: ObjectFull; closed: ClosedData }) {
  const { f } = t.object;
  const name = [c.owner_first_name, c.owner_last_name].filter(Boolean).join(" ");
  return (
    <>
      <Facts rows={[[f.house, c.house], [f.entrance, c.entrance], [f.flat, c.flat], [f.final_price.replace(/,.*/, ""), o.deal === "sale" && c.final_price !== null && money(c.final_price)]]} />
      {c.owner_phone && (
        <div className="row">
          <Avatar name={name || "?"} />
          <div className="grow">
            <p className="strong"><Link href={`/crm/owners/${c.owner_id}`}>{name || t.object.noName}</Link></p>
            {[c.owner_phone, c.owner_phone2].map((phone) => phone && <p key={phone} className="small num"><a href={`tel:${phone}`}>{formatPhone(phone)}</a></p>)}
          </div>
          <a className="btn icon soft" href={`tel:${c.owner_phone}`} aria-label={t.object.callOwner}><Icon name="phone" /></a>
        </div>
      )}
      {c.note && <p style={{ whiteSpace: "pre-line" }}>{c.note}</p>}
    </>
  );
}
