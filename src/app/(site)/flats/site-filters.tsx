"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { rememberCatalog } from "@/components/back-link";
import { FilterFields } from "@/components/filter-fields";
import { Icon } from "@/components/icons";
import { getDict, type Lang } from "@/i18n";
import { SITE_FEATURES } from "@/lib/object";
import { countFilters, readForm, SORTS, toQuery, toUrl, type Filters } from "@/lib/filters";

/** На компьютере фильтры всегда рядом со списком, на телефоне открываются кнопкой. */
export function SiteFilters({ lang, filters: f }: { lang: Lang; filters: Filters }) {
  const { site, object: t } = getDict(lang);
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const address = useSearchParams().toString();
  useEffect(() => rememberCatalog("/flats", address), [address]);
  const count = countFilters(f);

  function apply() {
    const next = readForm(new FormData(form.current!));
    setOpen(false);
    // Тот же адрес страницу не перерисует, поэтому непринятый ввод убираем сами.
    if (JSON.stringify(next) === JSON.stringify(toQuery(f))) return form.current!.reset();
    start(() => router.push(`/flats?${toUrl(next)}`));
  }
  return (
    <form ref={form} action="/flats" role="search" onSubmit={(event) => { event.preventDefault(); apply(); }}>
      <input type="hidden" name="deal" value={f.deal} />
      <div className="search"><Icon name="search" /><input name="q" type="search" enterKeyHint="search" defaultValue={f.q} aria-label={t.search} placeholder={site.searchHint} autoComplete="off" /></div>
      <div className="row tools">
        <button type="button" className="btn line mob grow" aria-expanded={open} onClick={() => setOpen(!open)}><Icon name="filter" />{t.filters.title}{count > 0 && `, ${count}`}</button>
        <label className="f grow"><span className="only-desk">{t.sortLabel}</span>
          <select name="sort" defaultValue={f.sort} onChange={apply} aria-label={t.sortLabel}>{SORTS.map((s) => <option key={s} value={s}>{t.sort[s]}</option>)}</select>
        </label>
      </div>
      <div className="filters" hidden={!open}>
        <FilterFields t={t} filters={f} features={SITE_FEATURES} />
        <div className="bar"><button className="btn wide" disabled={pending}>{t.filters.show}</button></div>
      </div>
    </form>
  );
}
