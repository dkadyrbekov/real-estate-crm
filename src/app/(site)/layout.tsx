import Link from "next/link";
import { setLang } from "@/app/actions";
import { Icon, Logo } from "@/components/icons";
import { currentLang, dict } from "@/i18n/server";
import { AGENCY_PHONE } from "@/lib/agency";
import { formatPhone } from "@/lib/phone";
import { whatsapp } from "@/lib/share";
import { SiteNav } from "./site-nav";

export default async function SiteLayout({ children }: LayoutProps<"/">) {
  const [{ site: t }, lang] = [await dict(), await currentLang()];
  const other = lang === "ru" ? "kk" : "ru";
  return (
    <>
      <header className="site shead">
        <Link href="/" className="logo" aria-label="Kvartal"><Logo size={34} /></Link>
        <SiteNav label={t.menu} names={{ sale: t.buy, rent: t.rent }} />
        <form action={setLang} className="inline"><button className="btn soft sm" name="lang" value={other} lang={other}>{other === "kk" ? "Қазақша" : "Русский"}</button></form>
        <a className="btn line sm" href={`tel:${AGENCY_PHONE}`} aria-label={t.call}><Icon name="phone" /><span className="only-desk num">{formatPhone(AGENCY_PHONE)}</span></a>
      </header>
      <main>{children}</main>
      <footer className="site foot">
        <div className="stack" style={{ gap: 6 }}>
          <h2>{t.footTitle}</h2>
          <p>{t.footText}</p>
        </div>
        <div className="row wrap">
          <a className="btn" href={`tel:${AGENCY_PHONE}`}><Icon name="phone" />{t.call}</a>
          <a className="btn soft" target="_blank" rel="noreferrer" href={whatsapp(t.askAny, AGENCY_PHONE)}>WhatsApp</a>
        </div>
        <Link href="/login" className="small tostaff">{t.staff}</Link>
      </footer>
    </>
  );
}
