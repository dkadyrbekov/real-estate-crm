import Link from "next/link";
import { notFound } from "next/navigation";
import { Icon } from "@/components/icons";
import { Facts, Note, Private } from "@/components/ui";
import { currentLang, dict } from "@/i18n/server";
import { requireStaff } from "@/lib/access";
import { shortDate } from "@/lib/date";
import { getOwner, ownerObjects } from "@/lib/people";
import { fullName } from "@/lib/person";
import { formatPhone } from "@/lib/phone";
import { findOwner } from "../../objects/actions";
import { agentName, statusText } from "@/lib/object-text";
import { ObjectsTable, PersonTop } from "../../people-parts";
import { whoSees } from "../who-sees";

export default async function OwnerPage({ params }: PageProps<"/crm/owners/[id]">) {
  const me = await requireStaff();
  const t = await dict();
  const owner = await getOwner((await params).id);
  if (!owner) notFound();
  const [rows, lang] = [await ownerObjects(owner.id), await currentLang()];
  const mine = owner.agent_id === me.id;
  const found = mine ? (await Promise.all([owner.phone, owner.phone2 ?? ""].map(findOwner))).flat().filter((o) => o.agent.id !== me.id) : [];
  const names = (dismissed: boolean) => [...new Set(found.filter((o) => o.agent.dismissed === dismissed).map((o) => o.agent.name))].join(", ");
  const [others, gone] = [names(false), names(true)];
  return (
    <>
      <PersonTop t={t} back="/crm/owners" title={fullName(owner) || t.object.noName} phone={owner.phone} edit={`/crm/owners/${owner.id}/edit`} />
      <div className="two">
        <div className="stack" style={{ gap: 16 }}>
          <h2>{t.owners.flats}</h2>
          {rows.length ? <ObjectsTable t={t} rows={rows} last={(o) => `${t.object.deal[o.deal]}, ${statusText(t, o).toLowerCase()}`} /> : <p className="muted">{t.owners.noObjects}</p>}
          {mine && <Link className="btn line" style={{ alignSelf: "flex-start" }} href={`/crm/objects/new?owner=${owner.id}`}><Icon name="plus" />{t.owners.addFlat}</Link>}
        </div>
        <aside className="stack">
          {(others || gone) && <Note icon="warn" tone="warn">{others && <p className="strong">{t.object.form.ownerOther(others)}</p>}{gone && <p className="strong">{t.object.form.ownerGone(gone)}</p>}<p>{t.owners.alsoText}</p></Note>}
          <Private label={whoSees(t, me, owner, rows.some((o) => o.is_shared))}>
            <Facts rows={[
              [t.owners.main, <a key="1" className="num" href={`tel:${owner.phone}`}>{formatPhone(owner.phone)}</a>],
              [t.owners.second, owner.phone2 && <a key="2" className="num" href={`tel:${owner.phone2}`}>{formatPhone(owner.phone2)}</a>],
              [t.object.filters.agent, !mine && agentName(t, owner.agent)],
              [t.people.added, shortDate(owner.created_at, lang)], [t.people.changed, shortDate(owner.updated_at, lang)],
            ]} />
            {owner.note && <p style={{ whiteSpace: "pre-line" }}>{owner.note}</p>}
          </Private>
        </aside>
      </div>
    </>
  );
}
