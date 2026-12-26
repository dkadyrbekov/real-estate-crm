import Link from "next/link";
import { notFound } from "next/navigation";
import { Confirm, Form } from "@/components/form";
import { Icon } from "@/components/icons";
import { Avatar, Closed, Facts, Note, Private, Section } from "@/components/ui";
import type { Dict } from "@/i18n";
import { currentLang, dict } from "@/i18n/server";
import { isAdmin, requireStaff } from "@/lib/access";
import { decimal, money } from "@/lib/object";
import { getObject, type Closed as ClosedData, type ObjectFull } from "@/lib/objects";
import { formatPhone } from "@/lib/phone";
import { photoUrl } from "@/lib/photo-url";
import { setShared } from "../actions";
import { summary } from "../texts";
import { Gallery } from "./gallery";
import { StatusSelect } from "./status-select";

type Options = Dict["object"]["opt"];
const option = <K extends keyof Options>(t: Dict, field: K, value: string | null) => value && (t.object.opt[field] as Record<string, string>)[value];
const yes = (value: boolean | null) => (value === null ? null : value ? "yes" : "no");

export default async function ObjectPage({ params }: PageProps<"/crm/objects/[id]">) {
  const me = await requireStaff();
  const t = await dict();
  const found = await getObject((await params).id);
  if (!found) notFound();
  const { object: o, closed } = found;
  const mine = o.agent_id === me.id;
  const other = o.deal === "sale" ? "rent" : "sale";
  const locale = (await currentLang()) === "kk" ? "kk-KZ" : "ru-RU";
  const date = (iso: string) => {
    const at = new Date(iso);
    const year = at.getFullYear() === new Date().getFullYear() ? undefined : "numeric";
    return at.toLocaleDateString(locale, { day: "numeric", month: "long", year, timeZone: "Asia/Almaty" });
  };
  const [added, changed] = [date(o.created_at), date(o.updated_at)];
  const tags = [
    ...o.features.map((x) => t.object.list.features[x as keyof Dict["object"]["list"]["features"]]),
    ...o.appliances.map((x) => t.object.list.appliances[x as keyof Dict["object"]["list"]["appliances"]]),
    ...o.tenants.map((x) => t.object.list.tenants[x as keyof Dict["object"]["list"]["tenants"]]),
  ];
  const head = (
    <div className="stack" style={{ gap: 4 }}>
      <p className="price" style={{ fontSize: 34 }}>{o.deal === "rent" ? t.object.perMonth(money(o.price)) : money(o.price)}</p>
      <p className="strong" style={{ fontSize: 18 }}>{summary(t, o)}{o.floor !== null && `, ${t.object.floor(o.floor, o.floors)}`}</p>
      <p className="muted">{o.deal === "sale" && o.area && `${t.object.perMeter(money(o.price / o.area))}. `}{t.object.added(added)}{changed !== added && `, ${t.object.changed(changed)}`}</p>
    </div>
  );
  return (
    <>
      <div className="top">
        <Link href={`/crm/objects?deal=${o.deal}`} className="btn icon soft" aria-label={t.common.back}><Icon name="back" /></Link>
        <h1>{t.object.number(o.id)}</h1>
        {closed && <Link href={`/crm/objects/${o.id}/edit`} className="btn"><Icon name="edit" />{t.object.edit}</Link>}
      </div>
      <div className="two objv">
        <div className="stack omain" style={{ gap: 24 }}>
          <Gallery photos={o.photos.map((p) => ({ id: p.id, full: photoUrl(o.id, p.id), small: photoUrl(o.id, p.id, true) }))} alt={t.object.photo} empty={t.object.noPhoto} texts={t.object.gallery} />
          <div className="only-phone ohead">{head}</div>
          <Params t={t} o={o} />
          {(o.description || tags.length > 0) && (
            <Section title={t.object.form.text}>
              {o.description && <p style={{ whiteSpace: "pre-line", maxWidth: "70ch" }}>{o.description}</p>}
              {tags.length > 0 && <ul className="tags">{tags.map((x) => <li key={x}>{x}</li>)}</ul>}
            </Section>
          )}
        </div>
        <aside className="stack" style={{ gap: 18 }}>
          <div className="only-desk">{head}</div>
          {o.is_shared && <Note icon="open" tone="ok"><p className="strong">{t.object.sharedTitle}</p><p>{t.object.sharedText(o.agent.full_name)}</p></Note>}
          {closed ? (
            <Private label={o.is_shared ? t.object.privateShared : mine && !isAdmin(me) ? t.object.private : t.object.privateAdmin}><Secret t={t} o={o} closed={closed} /></Private>
          ) : (
            <Closed items={o.deal === "sale" ? t.object.hidden : t.object.hiddenRent} label={t.object.closedWord} />
          )}
          {!mine && (
            <div className="stack" style={{ background: "var(--sky-soft)", padding: 16 }}>
              <div className="row">
                <Avatar name={o.agent.full_name} size={44} />
                <div><p className="strong">{t.object.leads(o.agent.full_name)}</p><p className="muted num">{formatPhone(o.agent.phone)}</p></div>
              </div>
              {!closed && <p>{t.object.leadsHelp}</p>}
              <a className="btn" href={`tel:${o.agent.phone}`}><Icon name="phone" />{t.object.call}</a>
            </div>
          )}
          {closed && <StatusSelect id={o.id} deal={o.deal} status={o.status} label={t.object.statusLabel} names={{ ...t.object.status, closed: t.object.status.closed[o.deal] }} />}
          {closed && <Link className="btn soft" href={`/crm/objects/new?copy=${o.id}`}><Icon name="copy" />{other === "rent" ? t.object.makeRent : t.object.makeSale}</Link>}
          {isAdmin(me) && (
            <Confirm open={o.is_shared ? t.object.unshare : t.object.share} ask={o.is_shared ? t.object.unshareAsk : t.object.shareAsk} cancel={t.common.cancel}>
              <Form action={setShared.bind(null, o.id, !o.is_shared)} submit={o.is_shared ? t.object.unshare : t.object.share} />
            </Confirm>
          )}
        </aside>
      </div>
    </>
  );
}

function Params({ t, o }: { t: Dict; o: ObjectFull }) {
  const { f } = t.object;
  const plain = (label: string) => label.replace(/,.*/, "");
  return (
    <div className="g2 one" style={{ gap: "0 40px" }}>
      <Facts rows={[
        [f.district, option(t, "district", o.district)],
        [f.street, o.street],
        [plain(f.landmark), o.landmark],
        [f.complex, o.complex],
        [f.housing_class, option(t, "housing_class", o.housing_class)],
        [f.building, option(t, "building", o.building)],
        [f.year, o.year],
        [f.exchange, option(t, "exchange", yes(o.exchange))],
        [plain(f.deposit), o.deposit !== null && money(o.deposit)],
        [f.utilities, option(t, "utilities", o.utilities)],
        [f.available_from, o.available_from?.split("-").reverse().join(".")],
      ]} />
      <Facts rows={[
        [f.rooms, o.rooms],
        [plain(f.area), o.area !== null && t.object.area(decimal(o.area))],
        [plain(f.kitchen_area), o.kitchen_area !== null && t.object.area(decimal(o.kitchen_area))],
        [f.floor, o.floor !== null && t.object.floor(o.floor, o.floors)],
        [f.floors, o.floor === null && o.floors],
        [f.lift, option(t, "lift", yes(o.lift))],
        [f.ceiling, o.ceiling !== null && decimal(o.ceiling)],
        [f.bathroom, option(t, "bathroom", o.bathroom)],
        [f.renovation, option(t, "renovation", o.renovation)],
        [f.furniture, option(t, "furniture", o.furniture)],
      ]} />
    </div>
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
            <p className="strong">{name || t.object.noName}</p>
            {[c.owner_phone, c.owner_phone2].map((phone) => phone && <p key={phone} className="small num"><a href={`tel:${phone}`}>{formatPhone(phone)}</a></p>)}
          </div>
          <a className="btn icon soft" href={`tel:${c.owner_phone}`} aria-label={t.object.callOwner}><Icon name="phone" /></a>
        </div>
      )}
      {c.note && <p style={{ whiteSpace: "pre-line" }}>{c.note}</p>}
    </>
  );
}
