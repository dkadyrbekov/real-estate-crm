"use client";

import Link from "next/link";
import { Field, Form } from "@/components/form";
import { Icon } from "@/components/icons";
import { Private } from "@/components/ui";
import { getDict, type Lang } from "@/i18n";
import { CHOICES } from "@/lib/object";
import { priceText, type Client } from "@/lib/person";
import { ContactFields } from "../contact-fields";
import { saveClient } from "../people-actions";

export function ClientForm({ lang, client: c, label }: { lang: Lang; client: Client | null; label: string }) {
  const t = getDict(lang);
  const x = t.clients;
  const checks = (name: "districts" | "rooms" | "renovation" | "furniture", title: string, options: readonly (readonly [string, string])[]) => (
    <fieldset className="checks"><legend>{title}</legend>
      <div className="chips">
        {options.map(([key, text]) => <label key={key} className="chip"><input type="checkbox" name={name} value={key} defaultChecked={(c?.[name] ?? []).map(String).includes(key)} />{text}</label>)}
      </div>
    </fieldset>
  );
  const flag = (name: "not_first" | "not_last") => <label className="chip"><input type="checkbox" name={name} defaultChecked={c?.[name]} />{t.object.filters[name]}</label>;
  const options = (key: "district" | "renovation" | "furniture") => CHOICES[key].map((o) => [o, (t.object.opt[key] as Record<string, string>)[o]!] as const);
  return (
    <div className="narrow">
      <div className="top">
        <Link href={c ? `/crm/clients/${c.id}` : "/crm/clients"} className="btn icon soft" aria-label={t.common.back}><Icon name="back" /></Link>
        <h1>{c ? x.editing : x.new}</h1>
      </div>
      <Form action={saveClient.bind(null, c?.id ?? null)} submit={x.save}>
        <Private label={label}><ContactFields t={t} person={c} /></Private>
        <h2>{x.looksFor}</h2>
        <fieldset className="checks"><legend>{x.wants}</legend>
          <div className="chips">
            {(["sale", "rent"] as const).map((d) => <label key={d} className="chip"><input type="radio" name="deal" value={d} defaultChecked={(c?.deal ?? "sale") === d} />{x.deal[d]}</label>)}
          </div>
        </fieldset>
        {checks("rooms", t.object.f.rooms, [["1", "1"], ["2", "2"], ["3", "3"], ["4", t.object.filters.four]])}
        {checks("districts", x.districts, options("district"))}
        <div className="g2">
          <Field label={x.budgetTo} name="price_max" inputMode="decimal" defaultValue={priceText(c?.price_max ?? null)} autoComplete="off" />
          <Field label={x.areaFrom} name="area_min" inputMode="decimal" defaultValue={c?.area_min?.toString().replace(".", ",") ?? ""} autoComplete="off" />
        </div>
        <div className="chips">{flag("not_first")}{flag("not_last")}</div>
        {checks("renovation", t.object.f.renovation, options("renovation"))}
        {checks("furniture", t.object.f.furniture, options("furniture"))}
        <p className="muted small">{x.anyHint}</p>
        <Private label={label}><label className="f"><span>{t.people.note}</span><textarea name="note" rows={4} maxLength={2000} defaultValue={c?.note ?? ""} placeholder={x.noteHint} /></label></Private>
      </Form>
    </div>
  );
}
