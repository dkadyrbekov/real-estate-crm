import { Field, Form } from "@/components/form";
import { Gate } from "@/components/gate";
import { dict } from "@/i18n/server";
import { MIN_PASSWORD } from "@/lib/password";
import { createOwner } from "./actions";
import { TokenField } from "./token-field";

export default async function SetupPage() {
  const t = await dict();
  return (
    <Gate title={t.setup.title}>
      <p>{t.setup.lead}</p>
      <Form action={createOwner} submit={t.setup.submit}>
        <TokenField />
        <Field label={t.common.name} name="name" autoComplete="name" required />
        <Field label={t.staff.phoneLogin} name="phone" type="tel" autoComplete="username" placeholder="+7 700 000 00 00" required />
        <Field label={t.login.password} hint={t.password.hint} name="password" type="password" autoComplete="new-password" minLength={MIN_PASSWORD} required />
        <Field label={t.password.again} name="again" type="password" autoComplete="new-password" required />
      </Form>
    </Gate>
  );
}
