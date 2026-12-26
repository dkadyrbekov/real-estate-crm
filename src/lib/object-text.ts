import type { Dict } from "@/i18n";
import { decimal, money, type Deal, type Status } from "@/lib/object";
import type { Details, ObjectRow } from "@/lib/objects";

export const statusText = (t: Dict, o: { deal: Deal; status: Status }) =>
  o.status === "closed" ? t.object.status.closed[o.deal] : t.object.status[o.status];

export const summary = (t: Dict, o: Pick<ObjectRow, "rooms" | "area">) =>
  [t.object.rooms(o.rooms), o.area !== null && t.object.area(decimal(o.area))].filter(Boolean).join(", ");

type Options = Dict["object"]["opt"];
/** Слово из справочника. Пусто: поле не заполнено. */
export const optionText = (t: Dict, field: keyof Options, value: string | null) => value && (t.object.opt[field] as Record<string, string>)[value];
export const district = (t: Dict, key: string) => optionText(t, "district", key);

export const whereText = (t: Dict, o: Pick<ObjectRow, "district" | "complex" | "landmark"> & { street?: string | null }) =>
  [t.object.inDistrict(district(t, o.district) ?? ""), o.complex ?? o.street, o.landmark].filter(Boolean).join(", ");

export const priceText = (t: Dict, o: { deal: Deal; price: number }) => (o.deal === "rent" ? t.object.perMonth(money(o.price)) : money(o.price));

/** Особенности, техника и кому сдаётся одним списком. */
export const tagsOf = (t: Dict, o: Pick<Details, "features" | "appliances" | "tenants">): string[] => {
  const { list } = t.object;
  return [
    ...o.features.map((x) => list.features[x as keyof typeof list.features]),
    ...o.appliances.map((x) => list.appliances[x as keyof typeof list.appliances]),
    ...o.tenants.map((x) => list.tenants[x as keyof typeof list.tenants]),
  ];
};

/** Имя агента, у уволенного с пометкой. */
export const agentName = (t: Dict, agent: { full_name: string; status: "active" | "dismissed" }) =>
  agent.status === "dismissed" ? `${agent.full_name} (${t.staff.notWorking})` : agent.full_name;
