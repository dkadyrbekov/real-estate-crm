import type { Dict } from "@/i18n";
import { decimal, type Deal, type Status } from "@/lib/object";
import type { ObjectRow } from "@/lib/objects";

export const statusText = (t: Dict, o: { deal: Deal; status: Status }) =>
  o.status === "closed" ? t.object.status.closed[o.deal] : t.object.status[o.status];

export const summary = (t: Dict, o: Pick<ObjectRow, "rooms" | "area">) =>
  [t.object.rooms(o.rooms), o.area !== null && t.object.area(decimal(o.area))].filter(Boolean).join(", ");

export const district = (t: Dict, key: string) => t.object.opt.district[key as keyof Dict["object"]["opt"]["district"]];

export const whereText = (t: Dict, o: Pick<ObjectRow, "district" | "complex" | "street" | "landmark">) =>
  [district(t, o.district), o.complex ?? o.street, o.landmark].filter(Boolean).join(", ");
