import { currentLang, dict } from "@/i18n/server";
import { requireStaff } from "@/lib/access";
import { OwnerForm } from "../owner-form";

export default async function NewOwnerPage() {
  const me = await requireStaff();
  return <OwnerForm lang={await currentLang()} owner={null} agent={me.id} label={(await dict()).object.private} />;
}
