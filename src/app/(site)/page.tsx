import type { Metadata } from "next";
import Link from "next/link";
import { Photo } from "@/components/ui";
import { currentLang, dict } from "@/i18n/server";
import { DEALS } from "@/lib/object";
import { district } from "@/lib/object-text";
import { districtCounts, newestFlats } from "@/lib/site";
import { Cards } from "./cards";
import { QuickSearch } from "./quick-search";

export async function generateMetadata(): Promise<Metadata> {
  const { site: t } = await dict();
  return { title: `${t.metaTitle} | Kvartal`, description: t.metaText };
}

export default async function Home() {
  const [t, lang, rows, districts] = await Promise.all([dict(), currentLang(), newestFlats(5), districtCounts()]);
  const names = { sale: t.site.buy, rent: t.site.rent };
  return (
    <>
      <div className="site hero">
        <div className="stack"><h1>{t.site.title}</h1><QuickSearch lang={lang} /></div>
        <Photo src="/hero.jpg" alt={t.site.hero} className="cut l" first />
      </div>
      <section className="site block">
        <h2>{t.site.fresh}</h2>
        {rows.length ? <Cards t={t} rows={rows} big /> : <p>{t.site.soon}</p>}
      </section>
      <section className="site block sky">
        <h2>{t.site.byDistrict}</h2>
        <ul className="dist">
          {districts.map(({ district: key, counts }) => (
            <li key={key}>
              <strong>{district(t, key)}</strong>
              {DEALS.map((deal) => <Link key={deal} href={`/flats?deal=${deal}&district=${key}`}>{names[deal]}: {counts[deal]}</Link>)}
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
