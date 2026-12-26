"use client";

import type { ReactNode } from "react";
import type { Dict } from "@/i18n";
import { RANGES, ROOMS, SELECTS, type Filters } from "@/lib/filters";
import { CHOICES, groups, LISTS } from "@/lib/object";

/** Поля фильтров, общие для каталога CRM и сайта. children: списки, которые есть только в CRM. */
export function FilterFields({ t, filters: f, features = LISTS.features, children }: { t: Dict["object"]; filters: Filters; features?: readonly string[]; children?: ReactNode }) {
  const x = t.filters;
  const sale = f.deal === "sale";
  const checks = (name: "district" | "rooms" | "features", options: readonly string[], label: (o: string) => string, title: string) => (
    <fieldset className="checks"><legend>{title}</legend>
      <div className="chips">
        {options.map((o) => <label key={o} className="chip"><input type="checkbox" name={name} value={o} defaultChecked={f[name].includes(o)} />{label(o)}</label>)}
      </div>
    </fieldset>
  );
  const plain = (label: string) => label.replace(/,.*/, "");
  const names = (key: "district" | (typeof SELECTS)[number]) => t.opt[key] as Record<string, string>;

  return (
    <>
      {checks("district", CHOICES.district, (o) => names("district")[o]!, t.f.district)}
      {checks("rooms", ROOMS, (o) => (o === "4" ? x.four : o), x.rooms)}
      <div className="g4 pairs">
        {RANGES.map((key) => (
          <fieldset key={key} className="checks"><legend>{key === "price" && !sale ? x.rent : x[key]}</legend>
            <div className="row">
              {(["min", "max"] as const).map((end) => {
                const value = f[end][key];
                const text = end === "min" ? x.from : x.to;
                return <div className="f grow" key={end}><input name={`${key}_${end}`} inputMode={key === "price" || key === "area" ? "decimal" : "numeric"} placeholder={text} aria-label={`${plain(key === "price" && !sale ? x.rent : x[key])} ${text}`} defaultValue={value === undefined ? "" : key === "price" ? groups(value) : value} autoComplete="off" /></div>;
              })}
            </div>
          </fieldset>
        ))}
      </div>
      <div className="chips">
        {(["not_first", "not_last"] as const).map((key) => <label key={key} className="chip"><input type="checkbox" name={key} value="1" defaultChecked={f[key]} />{x[key]}</label>)}
      </div>
      <div className="g4">
        {SELECTS.filter((key) => sale || (key !== "housing_class" && key !== "building")).map((key) => (
          <FilterSelect key={key} name={key} value={f.select[key]} any={x.any} options={CHOICES[key].map((o) => [o, names(key)[o]!])} label={t.f[key]} />
        ))}
        <label className="f"><span>{t.f.complex}</span><input name="complex" defaultValue={f.complex} autoComplete="off" /></label>
        {children}
      </div>
      {sale && checks("features", features, (o) => (t.list.features as Record<string, string>)[o]!, t.f.features)}
    </>
  );
}

export function FilterSelect({ name, value, any, options, label }: { name: string; value: string | undefined; any: string; options: (readonly [string, string])[]; label: string }) {
  return (
    <label className="f"><span>{label}</span>
      <select name={name} defaultValue={value ?? ""}><option value="">{any}</option>{options.map(([key, text]) => <option key={key} value={key}>{text}</option>)}</select>
    </label>
  );
}
