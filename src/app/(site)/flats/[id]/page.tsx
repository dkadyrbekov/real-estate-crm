import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BackLink } from "@/components/back-link";
import { Gallery } from "@/components/gallery";
import { Icon } from "@/components/icons";
import { Videos } from "@/components/videos";
import { ObjectParams } from "@/components/object-params";
import { dict } from "@/i18n/server";
import { AGENCY_PHONE } from "@/lib/agency";
import { money } from "@/lib/object";
import { priceText, summary, tagsOf, whereText } from "@/lib/object-text";
import { photoUrl } from "@/lib/photo-url";
import { whatsapp } from "@/lib/share";
import { flatVideos, getFlat, similarFlats } from "@/lib/site";
import { siteUrl } from "@/lib/site-url";
import { Cards } from "../../cards";

/** Заголовок, текст и фото, которые WhatsApp показывает под ссылкой. */
export async function generateMetadata({ params }: PageProps<"/flats/[id]">): Promise<Metadata> {
  const [t, o] = [await dict(), await getFlat((await params).id)];
  if (!o) return { title: `${t.site.gone} | Kvartal` };
  const title = `${summary(t, o)}, ${priceText(t, o)}`;
  const description = [whereText(t, o), o.description].filter(Boolean).join(". ").slice(0, 200);
  const photo = o.photos[0];
  return {
    title: `${title} | Kvartal`, description,
    openGraph: { title, description, siteName: "Kvartal", images: photo && [{ url: photoUrl(o.id, photo.id), width: photo.width, height: photo.height }] },
  };
}

export default async function Flat({ params }: PageProps<"/flats/[id]">) {
  const [t, o] = [await dict(), await getFlat((await params).id)];
  if (!o) notFound();
  const [similar, videos, site] = await Promise.all([similarFlats(o), flatVideos(o.id), siteUrl()]);
  const tags = tagsOf(t, o);
  return (
    <div className="site block flat">
      <BackLink catalog="/flats" deal={o.deal} label={t.site.back[o.deal]} text />
      <Gallery photos={o.photos.map((p) => ({ id: p.id, full: photoUrl(o.id, p.id), small: photoUrl(o.id, p.id, true) }))} alt={t.object.photo} empty={t.object.noPhoto} texts={t.object.gallery} />
      <div className="two">
        <div className="stack" style={{ gap: 22 }}>
          <div className="stack" style={{ gap: 6 }}>
            <h1>{priceText(t, o)}</h1>
            <p className="strong" style={{ fontSize: 19 }}>{summary(t, o)}{o.floor !== null && `, ${t.object.floor(o.floor, o.floors)}`}</p>
            <p className="muted">{whereText(t, o)}{o.deal === "sale" && o.area && `. ${t.object.perMeter(money(o.price / o.area))}`}</p>
            <p className="muted">{t.object.number(o.id)}</p>
          </div>
          {o.description && <p style={{ whiteSpace: "pre-line", maxWidth: "62ch", overflowWrap: "anywhere" }}>{o.description}</p>}
          {videos.length > 0 && <section className="stack"><h2>{t.object.extras.videos}</h2><Videos object={o.id} items={videos} label={t.object.extras.kind.video} /></section>}
          <ObjectParams t={t} o={o} />
          {tags.length > 0 && <ul className="tags">{tags.map((x) => <li key={x}>{x}</li>)}</ul>}
        </div>
        <aside className="callbar">
          <p className="strong only-desk" style={{ fontSize: 18 }}>{t.site.like}</p>
          <p className="only-desk">{t.site.likeText(o.id)}</p>
          <div className="row">
            <a className="btn grow" href={`tel:${AGENCY_PHONE}`}><Icon name="phone" />{t.site.call}</a>
            <a className="btn line grow" target="_blank" rel="noreferrer" href={whatsapp(t.site.ask(o.id, `${site}/flats/${o.id}`), AGENCY_PHONE)}>WhatsApp</a>
          </div>
        </aside>
      </div>
      {similar.length > 0 && <section className="stack" style={{ gap: 18 }}><h2>{t.site.similar}</h2><Cards t={t} rows={similar} /></section>}
    </div>
  );
}
