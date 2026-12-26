import { notFound, redirect } from "next/navigation";
import { currentLang } from "@/i18n/server";
import { requireStaff } from "@/lib/access";
import { toValues } from "@/lib/object";
import { getObject } from "@/lib/objects";
import { ObjectForm } from "../../object-form";

export default async function EditObjectPage({ params }: PageProps<"/crm/objects/[id]/edit">) {
  const me = await requireStaff();
  const found = await getObject((await params).id);
  if (!found) notFound();
  if (!found.closed) redirect(`/crm/objects/${found.object.id}`);
  const { object, closed } = found;
  return (
    <ObjectForm
      lang={await currentLang()} id={object.id} initial={toValues({ ...object, ...closed })} photos={object.photos} source={object.id}
      shared={object.is_shared} agent={object.agent_id} draftKey={`kvartal:draft:${me.id}:${object.id}`} version={object.updated_at}
    />
  );
}
