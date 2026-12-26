import Link from "next/link";
import { redirect } from "next/navigation";
import { Field, Form } from "@/components/form";
import { Gate } from "@/components/gate";
import { dict } from "@/i18n/server";
import { currentStaff } from "@/lib/access";
import { login } from "./actions";

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  if (await currentStaff()) redirect("/crm");
  const t = await dict();
  if ((await searchParams).denied) {
    return (
      <Gate title={t.login.deniedTitle}>
        <p>{t.login.denied}</p>
        <p>{t.login.deniedHelp}</p>
        <Link href="/login" className="btn wide">{t.login.retry}</Link>
      </Gate>
    );
  }
  return (
    <Gate title={t.login.title}>
      <Form action={login} submit={t.login.submit}>
        <Field label={t.common.phone} name="phone" type="tel" autoComplete="username" placeholder="+7 700 000 00 00" required />
        <Field label={t.login.password} name="password" type="password" autoComplete="current-password" required />
      </Form>
      <p className="muted">{t.login.forgot}</p>
    </Gate>
  );
}
