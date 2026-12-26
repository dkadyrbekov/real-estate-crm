import Link from "next/link";
import { dict } from "@/i18n/server";

export default async function CrmNotFound() {
  const { notFound: t } = await dict();
  return <><h1>{t.title}</h1><p>{t.text}</p><Link className="btn" style={{ alignSelf: "flex-start" }} href="/crm/objects">{t.back}</Link></>;
}
