import { Field, Form } from "@/components/form";
import { LangSwitch } from "@/components/lang-switch";
import { currentLang, dict } from "@/i18n/server";
import { requireStaff } from "@/lib/access";
import { MIN_PASSWORD } from "@/lib/password";
import { formatPhone } from "@/lib/phone";
import { changePassword, logout } from "../../login/actions";

export default async function AccountPage() {
  const me = await requireStaff();
  const t = await dict();
  return (
    <div className="narrow">
      <div><h1>{me.full_name}</h1><p className="muted">{t.roles[me.role]}, <span className="num">{formatPhone(me.phone)}</span></p></div>
      <h2>{t.lang}</h2>
      <LangSwitch lang={await currentLang()} />
      <h2>{t.password.change}</h2>
      <Form action={changePassword} submit={t.password.change} tone="line">
        <Field label={t.password.current} name="current" type="password" autoComplete="current-password" required />
        <Field label={t.password.next} hint={t.password.hint} name="password" type="password" autoComplete="new-password" minLength={MIN_PASSWORD} required />
        <Field label={t.password.again} name="again" type="password" autoComplete="new-password" required />
      </Form>
      <form action={logout}><button className="btn soft wide">{t.account.logout}</button></form>
      <p className="muted">{t.account.logoutHint}</p>
    </div>
  );
}
