import { notFound, redirect } from "next/navigation";
import { currentLang } from "@/i18n/server";
import { requireStaff } from "@/lib/access";
import { toValues } from "@/lib/object";
import { getObject } from "@/lib/objects";
import { ownersOf } from "@/lib/people";
import { draftVersion, ownerValues } from "@/lib/person";
import { ObjectForm } from "../../object-form";

export default async function EditObjectPage({ params }: PageProps<"/crm/objects/[id]/edit">) {
  const me = await requireStaff();
  const found = await getObject((await params).id);
  if (!found) notFound();
  if (!found.closed) redirect(`/crm/objects/${found.object.id}`);
  const { object, closed, extras } = found;
  const initial = toValues({ ...object, ...closed });
  const owners = (await ownersOf(object.agent_id)).map(ownerValues);
  return (
    <ObjectForm
      lang={await currentLang()} id={object.id} initial={initial} owners={owners} photos={object.photos} extras={extras} source={object.id}
      shared={object.is_shared} agent={object.agent_id} draftKey={`kvartal:draft:${me.id}:${object.id}`} version={draftVersion(initial, object.updated_at)}
    />
  );
}
