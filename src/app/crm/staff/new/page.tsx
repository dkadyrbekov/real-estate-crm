import Link from "next/link";
import { Field } from "@/components/form";
import { Icon } from "@/components/icons";
import { dict } from "@/i18n/server";
import { requireAdmin } from "@/lib/access";
import { addStaff } from "../actions";
import { SecretForm } from "../secret";
import { secretTexts } from "../texts";

export default async function NewStaffPage() {
  const me = await requireAdmin();
  const t = await dict();
  return (
    <div className="narrow">
      <div className="top"><Link href="/crm/staff" className="btn icon soft" aria-label={t.common.back}><Icon name="back" /></Link><h1>{t.staff.addTitle}</h1></div>
      <SecretForm action={addStaff} submit={t.staff.create} texts={secretTexts(t, t.staff.createdTitle)}>
        <Field label={t.common.name} name="name" autoComplete="off" required />
        <Field label={t.staff.phoneLogin} name="phone" type="tel" autoComplete="off" placeholder="+7 700 000 00 00" required />
        {me.role === "owner" && (
          <div className="seg" role="radiogroup" aria-label={t.staff.role}>
            <label><input type="radio" name="role" value="agent" defaultChecked />{t.roles.agent}</label>
            <label><input type="radio" name="role" value="admin" />{t.roles.admin}</label>
          </div>
        )}
        <p className="muted">{t.staff.roleHint} {me.role !== "owner" && t.staff.onlyOwner}</p>
        <label className="f"><span>{t.staff.slots}</span>
          <select name="slots" defaultValue="1">{[1, 2, 3].map((n) => <option key={n}>{n}</option>)}</select>
        </label>
      </SecretForm>
    </div>
  );
}
