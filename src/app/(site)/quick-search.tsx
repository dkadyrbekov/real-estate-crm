"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { FilterSelect } from "@/components/filter-fields";
import { getDict, type Lang } from "@/i18n";
import { readForm, ROOMS, toUrl } from "@/lib/filters";
import { CHOICES, DEALS, type Deal } from "@/lib/object";

/** Быстрый поиск на главной. Без скрипта это обычная форма, адрес каталога тот же. */
export function QuickSearch({ lang }: { lang: Lang }) {
  const { site: t, object } = getDict(lang);
  const router = useRouter();
  const [deal, setDeal] = useState<Deal>("sale");
  const [pending, start] = useTransition();
  return (
    <form action="/flats" role="search" onSubmit={(event) => {
      event.preventDefault();
      const query = toUrl(readForm(new FormData(event.currentTarget)));
      start(() => router.push(`/flats?${query}`));
    }}>
      <div className="seg">
        {DEALS.map((d) => <label key={d}><input type="radio" name="deal" value={d} checked={deal === d} onChange={() => setDeal(d)} />{d === "sale" ? t.buy : t.rent}</label>)}
      </div>
      <div className="g2">
        <FilterSelect name="district" value={undefined} any={t.allDistricts} options={CHOICES.district.map((d) => [d, object.opt.district[d]])} label={object.f.district} />
        <FilterSelect name="rooms" value={undefined} any={t.anyRooms} options={ROOMS.map((r) => [r, r === "4" ? object.filters.four : r])} label={object.filters.rooms} />
        <label className="f"><span>{deal === "sale" ? t.priceTo : t.rentTo}</span><input name="price_max" inputMode="decimal" placeholder={deal === "sale" ? "45 000 000" : "200 000"} autoComplete="off" /></label>
        <label className="f"><span>{t.areaFrom}</span><input name="area_min" inputMode="decimal" placeholder="50" autoComplete="off" /></label>
      </div>
      <button className="btn wide big" disabled={pending}>{t.show}</button>
    </form>
  );
}
