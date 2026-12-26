import { currentLang } from "@/i18n/server";
import { requireStaff } from "@/lib/access";
import { emptyValues, toValues } from "@/lib/object";
import { getObject } from "@/lib/objects";
import { ownersOf } from "@/lib/people";
import { draftVersion, ownerValues } from "@/lib/person";
import { ObjectForm } from "../object-form";

export default async function NewObjectPage({ searchParams }: PageProps<"/crm/objects/new">) {
  const me = await requireStaff();
  const lang = await currentLang();
  const draft = `kvartal:draft:${me.id}`;
  const { deal, copy, owner } = await searchParams;
  // Свои хозяева: подсказка и привязка по телефону.
  const known = await ownersOf(me.id);
  const owners = known.map(ownerValues);
  const source = typeof copy === "string" ? await getObject(copy) : null;
  if (source?.closed) {
    // Та же квартира в другом виде сделки: отдельная запись, цена у неё своя.
    const { object, closed } = source;
    const values = toValues({ ...object, ...closed, deal: object.deal === "sale" ? "rent" : "sale", price: null, final_price: null, deposit: null });
    return <ObjectForm lang={lang} id={null} initial={values} photos={object.photos} source={object.id} copied agent={me.id} owners={owners} draftKey={`${draft}:copy:${object.id}`} version={draftVersion(values, object.updated_at)} />;
  }
  // Из карточки хозяина форма открывается уже с ним.
  const chosen = known.find((o) => String(o.id) === owner);
  if (chosen) return <ObjectForm lang={lang} id={null} initial={{ ...emptyValues("sale"), ...ownerValues(chosen) }} version={draftVersion(ownerValues(chosen))} photos={[]} agent={me.id} owners={owners} draftKey={`${draft}:owner:${chosen.id}`} />;
  return <ObjectForm lang={lang} id={null} owners={owners} initial={emptyValues(deal === "rent" ? "rent" : "sale")} photos={[]} agent={me.id} draftKey={draft} />;
}
