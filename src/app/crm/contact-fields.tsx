"use client";

import { useRef, useState } from "react";
import { ContactPicker } from "@/components/contact-picker";
import { Field } from "@/components/form";
import { Icon } from "@/components/icons";
import { Note } from "@/components/ui";
import type { Dict } from "@/i18n";
import type { PickedContact } from "@/lib/contact";
import type { Contact } from "@/lib/person";
import { formatPhone, parsePhone } from "@/lib/phone";
import { findOwner, type FoundOwner } from "./objects/actions";

/** Имя, телефоны. owner: проверить, не ведёт ли этого хозяина коллега. */
export function ContactFields({ t, person, owner }: { t: Dict; person: Contact | null; owner?: { agent: string } }) {
  const [found, setFound] = useState<{ phone: FoundOwner[]; phone2: FoundOwner[] }>({ phone: [], phone2: [] });
  const { f } = t.object;
  async function check(key: "phone" | "phone2", raw: string) {
    const phone = parsePhone(raw);
    const owners = owner && phone && phone !== person?.[key] ? await findOwner(phone) : [];
    setFound((now) => ({ ...now, [key]: owners }));
  }
  const box = useRef<HTMLDivElement>(null);
  function pick(contact: PickedContact) {
    for (const [name, value] of Object.entries(contact)) {
      const input = box.current?.querySelector<HTMLInputElement>(`[name="${name}"]`);
      if (input) input.value = value;
    }
    for (const key of ["phone", "phone2"] as const) void check(key, contact[key]);
  }
  const others = [...new Map([...found.phone, ...found.phone2].filter((o) => o.agent.id !== owner?.agent).map((o) => [o.agent.id, o])).values()];
  return (
    <>
      <ContactPicker t={t} onPick={pick} />
      <div className="g2 one" ref={box}>
        <Field label={f.owner_first_name} name="first_name" defaultValue={person?.first_name ?? ""} maxLength={60} autoComplete="off" />
        <Field label={f.owner_last_name} name="last_name" defaultValue={person?.last_name ?? ""} maxLength={60} autoComplete="off" />
        <Field label={t.common.phone} name="phone" type="tel" placeholder="+7 700 000 00 00" defaultValue={person ? formatPhone(person.phone) : ""} required autoComplete="off" onBlur={(event) => void check("phone", event.target.value)} />
        <Field label={f.owner_phone2} name="phone2" type="tel" defaultValue={person?.phone2 ? formatPhone(person.phone2) : ""} autoComplete="off" onBlur={(event) => void check("phone2", event.target.value)} />
      </div>
      {others.map((o) => (
        <Note key={o.agent.id} icon="warn" tone="warn">
          <p className="strong">{(o.agent.dismissed ? t.object.form.ownerGone : t.object.form.ownerOther)(o.agent.name)}</p>
          <p>{t.owners.otherText}</p>
          {o.agent.phone && <a className="btn line sm" style={{ alignSelf: "flex-start" }} href={`tel:${o.agent.phone}`}><Icon name="phone" />{t.object.call}</a>}
        </Note>
      ))}
    </>
  );
}
