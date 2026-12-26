import Link from "next/link";
import { notFound } from "next/navigation";
import { Confirm, Field, Form } from "@/components/form";
import { Icon } from "@/components/icons";
import { Note } from "@/components/ui";
import { currentLang, dict } from "@/i18n/server";
import { requireAdmin } from "@/lib/access";
import { shortDate } from "@/lib/date";
import { formatPhone } from "@/lib/phone";
import { activeStaff, listStaff, staffRecords } from "@/lib/staff";
import { dismissStaff, removeDevice, resetPassword, restoreStaff, setRole, setSlots, transferOwnership, updateStaff } from "../actions";
import { RecordsForm } from "../records-form";
import { SecretForm } from "../secret";
import { secretTexts } from "../texts";

const UUID = /^[0-9a-f-]{36}$/;
const MAX_SLOTS = 10;

export default async function StaffCardPage({ params }: PageProps<"/crm/staff/[id]">) {
  const me = await requireAdmin();
  const { id } = await params;
  const person = UUID.test(id) ? (await listStaff(id))[0] : undefined;
  if (!person) notFound();
  const t = await dict();
  const lang = await currentLang();
  const format = new Intl.DateTimeFormat(lang === "kk" ? "kk-KZ" : "ru-RU", {
    day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Almaty",
  });
  const date = (value: string) => format.format(new Date(value));
  const manage = me.role === "owner" || person.role === "agent";
  const limited = person.role !== "owner";
  const used = person.devices.length;
  const records = (await staffRecords()).get(id);
  const top = (
    <div className="top">
      <Link href="/crm/staff" className="btn icon soft" aria-label={t.common.back}><Icon name="back" /></Link>
      <h1>{person.full_name}</h1>
    </div>
  );

  if (person.dismissed_at) {
    const { records: r } = t.staff;
    const all = records ? records.objects + records.owners + records.clients : 0;
    const state = !records?.closed ? "open" : records.closed === all ? "closed" : "mixed";
    return (
      <>
        {top}
        <p className="muted">{t.roles[person.role]}, <span className="num">{formatPhone(person.phone)}</span></p>
        <div className="stack" style={{ maxWidth: 680, gap: 18 }}>
          <Note icon="lock">
            <p className="strong">{t.staff.closedOn(shortDate(person.dismissed_at, lang))}</p>
            <p>{!records ? r.none : state === "mixed" ? r.mixed(records.closed, all) : state === "open" ? r.open : manage ? r.closed : r.closedOwner}</p>
          </Note>
          {records && (
            <>
              {manage && <h2>{r.title}</h2>}
              <p>{r.count(records.objects, records.owners, records.clients)}</p>
              {manage && <RecordsForm lang={lang} id={id} state={state} agents={await activeStaff()} />}
            </>
          )}
          {manage ? (
            <Confirm open={t.staff.restore} ask={t.staff.restoreAsk} cancel={t.common.cancel}>
              <Form action={restoreStaff.bind(null, id)} submit={t.staff.restore} />
            </Confirm>
          ) : <p className="muted">{t.staff.onlyOwnerDecides}</p>}
        </div>
      </>
    );
  }

  return (
    <>
      {top}
      <p className="muted">{t.roles[person.role]}, <span className="num">{formatPhone(person.phone)}</span>, {t.owners.objects(records?.objects ?? 0)}{person.temporary && `. ${t.staff.temporary}`}</p>
      <div className="two">
        <section className="stack" style={{ gap: 16 }}>
          <div className="row between wrap"><h2>{t.staff.devices}</h2>{limited && <span className="strong">{t.staff.slotsUsed(used, person.slots)}</span>}</div>
          <p>{limited ? t.staff.devicesLead : t.staff.devicesOwner}</p>
          {person.denial && (
            <div className="note warn"><Icon name="warn" size={22} /><div>
              <p className="strong">{t.staff.denied}: {date(person.denial.created_at)}</p>
              <p>{t.staff.deniedNote(person.denial.label)}</p>
            </div></div>
          )}
          {used === 0 && <p className="muted">{t.staff.noDevices}</p>}
          {used > 0 && (
            <ul>
              {person.devices.map((device) => (
                <li key={device.id} className="dev">
                  <div><p className="strong">{device.label}</p>
                    <p className="muted small">{t.staff.firstLogin}: {date(device.first_login_at)}, {t.staff.lastSeen}: {date(device.last_seen_at)}</p></div>
                  {manage && (
                    <Confirm open={t.staff.remove} tone="line sm" ask={t.staff.removeAsk} cancel={t.common.cancel}>
                      <Form action={removeDevice.bind(null, device.id)} submit={t.staff.removeYes} />
                    </Confirm>
                  )}
                </li>
              ))}
            </ul>
          )}
          {manage && limited && (
            <div className="g2">
              {person.slots < MAX_SLOTS && <Form action={setSlots.bind(null, id, person.slots + 1)} submit={<><Icon name="plus" />{t.staff.addSlot}</>} />}
              {person.slots > Math.max(used, 1) && <Form action={setSlots.bind(null, id, person.slots - 1)} submit={t.staff.removeSlot} tone="line" />}
            </div>
          )}
        </section>
        {manage && (
          <aside className="stack" style={{ gap: 20 }}>
            <h2>{t.staff.edit}</h2>
            <Form action={updateStaff.bind(null, id)} submit={t.common.save} tone="line">
              <Field label={t.common.name} name="name" defaultValue={person.full_name} autoComplete="off" required />
              <Field label={t.common.phone} hint={t.staff.editHint} name="phone" type="tel" defaultValue={formatPhone(person.phone)} autoComplete="off" required />
            </Form>
            {limited && (
              <Confirm open={<><Icon name="key" />{t.staff.reset}</>} tone="soft wide" ask={t.staff.resetAsk} cancel={t.common.cancel}>
                <SecretForm action={resetPassword.bind(null, id)} submit={t.staff.resetYes} texts={secretTexts(t, t.staff.resetTitle)} />
              </Confirm>
            )}
            {me.role === "owner" && person.role === "agent" && (
              <Confirm key="admin" open={t.staff.makeAdmin} tone="line wide" ask={t.staff.makeAdminAsk} cancel={t.common.cancel}>
                <Form action={setRole.bind(null, id, "admin")} submit={t.staff.makeAdmin} />
              </Confirm>
            )}
            {me.role === "owner" && person.role === "admin" && (
              <>
                <Confirm key="agent" open={t.staff.makeAgent} tone="line wide" ask={t.staff.makeAgentAsk} cancel={t.common.cancel}>
                  <Form action={setRole.bind(null, id, "agent")} submit={t.staff.makeAgent} />
                </Confirm>
                {person.temporary ? <p className="muted">{t.staff.transferWait}</p> : (
                  <Confirm key="owner" open={t.staff.transfer} tone="line wide" ask={t.staff.transferAsk(person.full_name)} cancel={t.common.cancel}>
                    <Form action={transferOwnership.bind(null, id)} submit={t.staff.transferYes} />
                  </Confirm>
                )}
              </>
            )}
            {limited && (
              <Confirm key="dismiss" open={t.staff.dismiss} tone="line wide" ask={t.staff.dismissAsk} cancel={t.common.cancel}>
                <Form action={dismissStaff.bind(null, id)} submit={t.staff.dismiss} />
              </Confirm>
            )}
          </aside>
        )}
      </div>
    </>
  );
}
