import { notFound } from "next/navigation";
import { currentLang, dict } from "@/i18n/server";
import { requireStaff } from "@/lib/access";
import { getClient } from "@/lib/people";
import { whoSees } from "../../../owners/who-sees";
import { ClientForm } from "../../client-form";

export default async function EditClientPage({ params }: PageProps<"/crm/clients/[id]/edit">) {
  const me = await requireStaff();
  const client = await getClient((await params).id);
  if (!client) notFound();
  return <ClientForm lang={await currentLang()} client={client} label={whoSees(await dict(), me, client)} />;
}
