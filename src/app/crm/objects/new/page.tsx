import { currentLang } from "@/i18n/server";
import { requireStaff } from "@/lib/access";
import { emptyValues, toValues } from "@/lib/object";
import { getObject } from "@/lib/objects";
import { ObjectForm } from "../object-form";

export default async function NewObjectPage({ searchParams }: PageProps<"/crm/objects/new">) {
  const me = await requireStaff();
  const lang = await currentLang();
  const draft = `kvartal:draft:${me.id}`;
  const { deal, copy } = await searchParams;
  const source = typeof copy === "string" ? await getObject(copy) : null;
  if (source?.closed) {
    // Та же квартира в другом виде сделки: отдельная запись, цена у неё своя.
    const { object, closed } = source;
    const values = toValues({ ...object, ...closed, deal: object.deal === "sale" ? "rent" : "sale", price: null, final_price: null, deposit: null });
    return <ObjectForm lang={lang} id={null} initial={values} photos={object.photos} source={object.id} copied agent={me.id} draftKey={`${draft}:copy:${object.id}`} version={object.updated_at} />;
  }
  return <ObjectForm lang={lang} id={null} initial={emptyValues(deal === "rent" ? "rent" : "sale")} photos={[]} agent={me.id} draftKey={draft} />;
}
