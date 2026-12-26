import { redirect } from "next/navigation";
import { Field, Form } from "@/components/form";
import { Gate } from "@/components/gate";
import { Icon } from "@/components/icons";
import { dict } from "@/i18n/server";
import { currentStaff } from "@/lib/access";
import { MIN_PASSWORD } from "@/lib/password";
import { changePassword } from "../actions";

export default async function NewPasswordPage() {
  const me = await currentStaff();
  if (!me) redirect("/login");
  if (!me.must_change_password) redirect("/crm");
  const t = await dict();
  return (
    <Gate title={t.password.title}>
      <p>{t.password.lead}</p>
      <Form action={changePassword} submit={t.password.submit}>
        <Field label={t.password.next} hint={t.password.hint} name="password" type="password" autoComplete="new-password" minLength={MIN_PASSWORD} required />
        <Field label={t.password.again} name="again" type="password" autoComplete="new-password" required />
        {me.role !== "owner" && <div className="note"><Icon name="lock" size={22} /><p>{t.password.device}</p></div>}
      </Form>
    </Gate>
  );
}
