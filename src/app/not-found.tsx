import Link from "next/link";
import { Gate } from "@/components/gate";
import { dict } from "@/i18n/server";

export default async function NotFound() {
  const { notFound: t } = await dict();
  return <Gate title={t.title}><p>{t.text}</p><Link className="btn wide" href="/">{t.home}</Link></Gate>;
}
