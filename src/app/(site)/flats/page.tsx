import type { Metadata } from "next";
import Link from "next/link";
import type { Dict } from "@/i18n";
import { currentLang, dict } from "@/i18n/server";
import { noFilters, parseFilters, RANGES, SELECTS, toQuery, type Filters } from "@/lib/filters";
import { DEALS, decimal, groups, SITE_FEATURES, type Deal } from "@/lib/object";
import { optionText } from "@/lib/object-text";
import { listFlats, newestFlats } from "@/lib/site";
import { Icon } from "@/components/icons";
import { Cards } from "../cards";
import { SiteFilters } from "./site-filters";

const PAGE = 24;
const MAX = 480;

// Агент, статус, дата добавления и залог только для CRM.
function filtersOf(params: Parameters<typeof parseFilters>[0]): Filters {
  const f = parseFilters({ ...params, status: undefined, agent: undefined, period: undefined });
  return { ...f, features: f.features.filter((x) => (SITE_FEATURES as string[]).includes(x)) };
}

export async function generateMetadata({ searchParams }: PageProps<"/flats">): Promise<Metadata> {
  const { site: t } = await dict();
  return { title: `${t.back[filtersOf(await searchParams).deal]} | Kvartal`, description: t.metaText };
}

export default async function Flats({ searchParams }: PageProps<"/flats">) {
  const [t, lang, params] = [await dict(), await currentLang(), await searchParams];
  const f = filtersOf(params);
  const limit = Math.min(Math.max(Math.round(Number(params.n)) || PAGE, PAGE), MAX);
  const { rows, total } = await listFlats(f, limit);
  const others = total ? [] : await newestFlats(3, f.deal);
  const link = (next: Filters) => ({ pathname: "/flats", query: toQuery(next) });
  const chosen = conditions(t, f);
  const other = (deal: Deal) => link(parseFilters({ ...toQuery(f), deal, price_min: undefined, price_max: undefined }));
  return (
    <div className="site block cat">
      <aside>
        <div className="seg mob">{DEALS.map((d) => <Link key={d} href={other(d)} aria-current={d === f.deal ? "page" : undefined}>{d === "sale" ? t.site.buy : t.site.rent}</Link>)}</div>
        <SiteFilters key={JSON.stringify(toQuery(f))} lang={lang} filters={f} />
      </aside>
      <div className="stack found">
        <h1>{total ? t.site.found[f.deal](total) : t.site.none}</h1>
        {total === 0 && <p>{chosen.length ? t.site.noneText : t.site.noneYet}</p>}
        {chosen.length > 0 && (
          <div className="chips">
            {chosen.map(({ text, without }) => <Link key={text} href={link(without)} className="chip" aria-label={`${t.site.remove}: ${text}`}>{text}<Icon name="x" size={16} /></Link>)}
            {chosen.length > 1 && <Link href={link({ ...noFilters(f), q: "" })} className="chip bare">{t.site.reset}</Link>}
          </div>
        )}
        <Cards t={t} rows={rows} />
        {total > rows.length && limit < MAX && <Link className="btn line" scroll={false} href={{ pathname: "/flats", query: { ...toQuery(f), n: String(limit + PAGE) } }}>{t.object.more}</Link>}
        {others.length > 0 && <><h2>{t.site.others}</h2><Cards t={t} rows={others} /></>}
      </div>
    </div>
  );
}

/** Выбранные условия: текст и те же фильтры без него. */
function conditions(t: Dict, f: Filters): { text: string; without: Filters }[] {
  const { filters: x, f: names, list } = t.object;
  const out: { text: string; without: Filters }[] = [];
  if (f.q) out.push({ text: `«${f.q}»`, without: { ...f, q: "" } });
  for (const d of f.district) out.push({ text: optionText(t, "district", d)!, without: { ...f, district: f.district.filter((v) => v !== d) } });
  for (const r of f.rooms) out.push({ text: r === "4" ? `${x.rooms}: ${x.four}` : t.object.rooms(Number(r)), without: { ...f, rooms: f.rooms.filter((v) => v !== r) } });
  for (const key of RANGES) {
    const name = (key === "price" && f.deal === "rent" ? x.rent : x[key]).replace(/,.*/, "");
    const value = (n: number) => (key === "price" ? `${groups(n)}\u00a0₸` : key === "area" ? t.object.area(decimal(n)) : String(n));
    for (const end of ["min", "max"] as const) {
      const n = f[end][key];
      if (n !== undefined) out.push({ text: (end === "min" ? t.site.least : t.site.most)(name, value(n)), without: { ...f, [end]: { ...f[end], [key]: undefined } } });
    }
  }
  if (f.not_first) out.push({ text: x.not_first, without: { ...f, not_first: false } });
  if (f.not_last) out.push({ text: x.not_last, without: { ...f, not_last: false } });
  for (const key of SELECTS) if (f.select[key]) out.push({ text: `${names[key]}: ${optionText(t, key, f.select[key])}`, without: { ...f, select: { ...f.select, [key]: undefined } } });
  if (f.complex) out.push({ text: `${names.complex}: ${f.complex}`, without: { ...f, complex: "" } });
  for (const v of f.features) out.push({ text: list.features[v as keyof typeof list.features], without: { ...f, features: f.features.filter((y) => y !== v) } });
  return out;
}
