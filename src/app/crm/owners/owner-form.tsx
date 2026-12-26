"use client";

import Link from "next/link";
import { Form } from "@/components/form";
import { Icon } from "@/components/icons";
import { Private } from "@/components/ui";
import { getDict, type Lang } from "@/i18n";
import { NOTE_LIMIT, type Contact } from "@/lib/person";
import { ContactFields } from "../contact-fields";
import { saveOwner } from "../people-actions";

export function OwnerForm({ lang, owner, agent, label }: { lang: Lang; owner: Contact | null; agent: string; label: string }) {
  const t = getDict(lang);
  return (
    <div className="narrow">
      <div className="top">
        <Link href={owner ? `/crm/owners/${owner.id}` : "/crm/owners"} className="btn icon soft" aria-label={t.common.back}><Icon name="back" /></Link>
        <h1>{owner ? t.owners.editing : t.owners.new}</h1>
      </div>
      <Form action={saveOwner.bind(null, owner?.id ?? null)} submit={t.common.save}>
        <Private label={label}>
          <ContactFields t={t} person={owner} owner={{ agent }} />
          <label className="f"><span>{t.people.note}</span><textarea name="note" rows={4} maxLength={NOTE_LIMIT.owner} defaultValue={owner?.note ?? ""} placeholder={t.owners.noteHint} /></label>
        </Private>
      </Form>
    </div>
  );
}
