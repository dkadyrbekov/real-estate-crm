import Link from "next/link";
import { Photo } from "@/components/ui";
import type { Dict } from "@/i18n";
import { priceText, summary, whereText } from "@/lib/object-text";
import { photoUrl } from "@/lib/photo-url";
import type { SiteRow } from "@/lib/site";

/** big: первая квартира крупно. */
export function Cards({ t, rows, big = false }: { t: Dict; rows: SiteRow[]; big?: boolean }) {
  return (
    <div className={big ? "cards" : "cards c3"}>
      {rows.map((o, i) => {
        const large = big && i === 0;
        const photo = o.photos[0];
        return (
          <Link key={o.id} href={`/flats/${o.id}`} className={large ? "card big" : "card"}>
            {photo ? <Photo src={photoUrl(o.id, photo.id, !large)} alt={t.object.photo} className="cut" /> : <span className="nophoto hatch"><span>{t.object.noPhoto}</span></span>}
            <span className="price">{priceText(t, o)}</span>
            <span className="strong">{summary(t, o)}{o.floor !== null && `, ${t.object.floor(o.floor, o.floors)}`}</span>
            <span className="muted">{whereText(t, o)}</span>
          </Link>
        );
      })}
    </div>
  );
}
