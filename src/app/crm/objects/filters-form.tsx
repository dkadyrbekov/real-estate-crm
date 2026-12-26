"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { FilterFields, FilterSelect } from "@/components/filter-fields";
import { Icon } from "@/components/icons";
import { getDict, type Lang } from "@/i18n";
import { countFilters, noFilters, PERIODS, readForm, SORTS, toQuery, toUrl, type Filters } from "@/lib/filters";
import { STATUSES } from "@/lib/object";
import { rememberCatalog } from "@/components/back-link";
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
  useEffect(() => rememberCatalog("/crm/objects", address), [address]);

  function apply() {
    const next = readForm(new FormData(form.current!));
    setOpen(false);
    // Тот же адрес страницу не перерисует, поэтому непринятый ввод убираем сами.
    if (JSON.stringify(next) === JSON.stringify(toQuery(f))) return form.current!.reset();
    start(() => router.push(`/crm/objects?${toUrl({ ...next, ...(scope !== "all" && { scope }) })}`));
  }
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
        <FilterFields t={t} filters={f}>
          <FilterSelect name="status" value={f.status} any={x.all} options={STATUSES.map((s) => [s, s === "closed" ? t.status.closed[f.deal] : t.status[s]])} label={t.statusLabel} />
          <FilterSelect name="agent" value={f.agent} any={x.allAgents} options={agents.map((a) => [a.id, a.full_name])} label={x.agent} />
          <FilterSelect name="period" value={f.period} any={x.allTime} options={(Object.keys(PERIODS) as (keyof typeof PERIODS)[]).map((p) => [p, x[p]])} label={x.period} />
        </FilterFields>
        <div className="bar row">
          <Link className="btn line" onClick={() => { form.current!.reset(); setOpen(false); }} href={{ pathname: "/crm/objects", query: { ...toQuery(noFilters(f)), ...(scope !== "all" && { scope }) } }}>{x.reset}</Link>
          <button className="btn grow" disabled={pending}>{x.show}</button>
        </div>
      </div>
    </form>
  );
}
