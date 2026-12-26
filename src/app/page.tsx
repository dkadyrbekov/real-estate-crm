import Link from "next/link";
import { Gate } from "@/components/gate";
import { dict } from "@/i18n/server";

export default async function Home() {
  const t = await dict();
  return (
    <Gate title={t.home.title}>
      <p>{t.home.soon}</p>
      <Link href="/login" className="btn line wide">{t.home.staff}</Link>
    </Gate>
  );
}
