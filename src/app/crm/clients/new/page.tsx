import { currentLang, dict } from "@/i18n/server";
import { requireStaff } from "@/lib/access";
import { ClientForm } from "../client-form";

export default async function NewClientPage() {
  await requireStaff();
  return <ClientForm lang={await currentLang()} client={null} label={(await dict()).object.private} />;
}
