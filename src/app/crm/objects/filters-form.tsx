"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { Icon } from "@/components/icons";
import { getDict, type Lang } from "@/i18n";
import { countFilters, parseFilters, PERIODS, RANGES, ROOMS, SELECTS, SORTS, toQuery, type Filters } from "@/lib/filters";
import { CHOICES, groups, LISTS, STATUSES } from "@/lib/object";
import { rememberCatalog } from "./back-link";
import type { Scope } from "@/lib/objects";

/** Поиск, порядок и фильтры одной формой. Результат это адрес страницы, список строит сервер. */
export function FiltersForm({ lang, filters: f, scope, agents }: { lang: Lang; filters: Filters; scope: Scope; agents: { id: string; full_name: string }[] }) {
  const t = getDict(lang).object;
  const x = t.filters;
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const count = countFilters(f);
  const address = useSearchParams().toString();
  useEffect(() => rememberCatalog(address), [address]);
  const sale = f.deal === "sale";

  function apply() {
    const query = new URLSearchParams();
    for (const [key, value] of new FormData(form.current!)) if (typeof value === "string" && value.trim()) query.append(key, value.trim());
    const next = toQuery(parseFilters(Object.fromEntries([...query.keys()].map((key) => [key, query.getAll(key)]))));
    setOpen(false);
    // Тот же адрес страницу не перерисует, поэтому непринятый ввод убираем сами.
    if (JSON.stringify(next) === JSON.stringify(toQuery(f))) return form.current!.reset();
    const url = new URLSearchParams(Object.entries({ ...next, ...(scope !== "all" && { scope }) }).flatMap(([key, value]) => [value].flat().map((v) => [key, v])));
    start(() => router.push(`/crm/objects?${url}`));
  }
  const checks = (name: "district" | "rooms" | "features", options: readonly string[], label: (o: string) => string, title: string) => (
    <fieldset className="checks"><legend>{title}</legend>
      <div className="chips">
        {options.map((o) => <label key={o} className="chip"><input type="checkbox" name={name} value={o} defaultChecked={f[name].includes(o)} />{label(o)}</label>)}
      </div>
    </fieldset>
  );
  const select = (name: string, value: string | undefined, any: string, options: (readonly [string, string])[], label: string) => (
    <label className="f"><span>{label}</span>
      <select name={name} defaultValue={value ?? ""}><option value="">{any}</option>{options.map(([key, text]) => <option key={key} value={key}>{text}</option>)}</select>
    </label>
  );
  const plain = (label: string) => label.replace(/,.*/, "");
  const names = (key: "district" | (typeof SELECTS)[number]) => t.opt[key] as Record<string, string>;

  return (
    <form ref={form} role="search" onSubmit={(event) => { event.preventDefault(); apply(); }}>
      <input type="hidden" name="deal" value={f.deal} />
      <div className="row wrap finder">
        <div className="search"><Icon name="search" /><input name="q" type="search" enterKeyHint="search" defaultValue={f.q} aria-label={t.search} placeholder={t.searchHint} autoComplete="off" /></div>
        <button className="btn soft" disabled={pending}>{t.find}</button>
        <button type="button" className="btn line" aria-expanded={open} onClick={() => setOpen(!open)}><Icon name="filter" />{x.title}{count > 0 && `, ${count}`}</button>
        <label className="f"><span className="sr">{t.sortLabel}</span>
          <select name="sort" defaultValue={f.sort} onChange={apply}>{SORTS.map((s) => <option key={s} value={s}>{t.sort[s]}</option>)}</select>
        </label>
      </div>
      <div className="filters" hidden={!open}>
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
            <div key={key}>{select(key, f.select[key], x.any, CHOICES[key].map((o) => [o, names(key)[o]!]), t.f[key])}</div>
          ))}
          <label className="f"><span>{t.f.complex}</span><input name="complex" defaultValue={f.complex} autoComplete="off" /></label>
          {select("status", f.status, x.all, STATUSES.map((s) => [s, s === "closed" ? t.status.closed[f.deal] : t.status[s]]), t.statusLabel)}
          {select("agent", f.agent, x.allAgents, agents.map((a) => [a.id, a.full_name]), x.agent)}
          {select("period", f.period, x.allTime, (Object.keys(PERIODS) as (keyof typeof PERIODS)[]).map((p) => [p, x[p]]), x.period)}
        </div>
        {sale && checks("features", LISTS.features, (o) => (t.list.features as Record<string, string>)[o]!, t.f.features)}
        <div className="bar row">
          <Link className="btn line" onClick={() => { form.current!.reset(); setOpen(false); }} href={{ pathname: "/crm/objects", query: { ...toQuery({ ...f, district: [], rooms: [], features: [], min: {}, max: {}, not_first: false, not_last: false, complex: "", select: {}, status: undefined, agent: undefined, period: undefined }), ...(scope !== "all" && { scope }) } }}>{x.reset}</Link>
          <button className="btn grow" disabled={pending}>{x.show}</button>
        </div>
      </div>
    </form>
  );
}
