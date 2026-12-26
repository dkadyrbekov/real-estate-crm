import Link from "next/link";
import { dict } from "@/i18n/server";
import { newestFlats } from "@/lib/site";
import { Cards } from "../../cards";

export default async function FlatGone() {
  const [t, rows] = [await dict(), await newestFlats(3)];
  return (
    <div className="site block flat">
      <h1>{t.site.gone}</h1>
      <p>{t.site.goneText}</p>
      <Cards t={t} rows={rows} />
      <Link className="btn" style={{ alignSelf: "flex-start" }} href="/flats">{t.site.show}</Link>
    </div>
  );
}
