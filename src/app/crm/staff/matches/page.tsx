import Link from "next/link";
import { dict } from "@/i18n/server";
import { requireAdmin } from "@/lib/access";
import { ownerMatches } from "@/lib/people";
import { fullName } from "@/lib/person";
import { agentName } from "@/lib/object-text";
import { formatPhone } from "@/lib/phone";
import { StaffTabs } from "../tabs";

export default async function MatchesPage() {
  await requireAdmin();
  const t = await dict();
  const matches = await ownerMatches();
  return (
    <>
      <div className="top"><h1>{t.owners.matches}</h1></div>
      <StaffTabs t={t} matches={matches.length} current="matches" />
      <p className="muted">{matches.length ? t.owners.matchesLead : t.owners.noMatches}</p>
      {matches.map(({ phone, owners }) => (
        <section key={phone} className="sec">
          <h2 className="num">{formatPhone(phone)}</h2>
          <div className="g2 one">
            {owners.map((o) => (
              <div key={o.owner_id} className="stack" style={{ background: "var(--sky-soft)", padding: 16, gap: 4 }}>
                <Link className="strong" href={`/crm/owners/${o.owner_id}`}>{fullName(o) || t.object.noName}</Link>
                <p>{t.owners.keptBy(agentName(t, { full_name: o.agent_name, status: o.status }))}</p>
                <p className="muted">{o.objects ? t.owners.objects(o.objects) : t.owners.noObjects}</p>
              </div>
            ))}
          </div>
        </section>
      ))}
    </>
  );
}
