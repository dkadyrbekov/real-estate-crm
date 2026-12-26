import { notFound } from "next/navigation";
import { currentLang, dict } from "@/i18n/server";
import { requireStaff } from "@/lib/access";
import { getOwner, ownerObjects } from "@/lib/people";
import { whoSees } from "../../who-sees";
import { OwnerForm } from "../../owner-form";

export default async function EditOwnerPage({ params }: PageProps<"/crm/owners/[id]/edit">) {
  const me = await requireStaff();
  const owner = await getOwner((await params).id);
  if (!owner) notFound();
  const shared = (await ownerObjects(owner.id)).some((o) => o.is_shared);
  return <OwnerForm lang={await currentLang()} owner={owner} agent={owner.agent_id} label={whoSees(await dict(), me, owner, shared)} />;
}
