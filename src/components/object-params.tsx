import type { Dict } from "@/i18n";
import { decimal, money } from "@/lib/object";
import { optionText as option } from "@/lib/object-text";
import type { Details, ObjectRow } from "@/lib/objects";
import { Facts } from "./ui";

const yes = (value: boolean | null) => (value === null ? null : value ? "yes" : "no");

/** Параметры квартиры. На сайте улицы нет: она не приходит из базы. */
export function ObjectParams({ t, o }: { t: Dict; o: Details & Pick<ObjectRow, "district" | "complex" | "landmark" | "rooms" | "floor" | "floors" | "area"> & { street?: string | null } }) {
  const { f } = t.object;
  const plain = (label: string) => label.replace(/,.*/, "");
  return (
    <div className="g2 one" style={{ gap: "0 40px" }}>
      <Facts rows={[
        [f.district, option(t, "district", o.district)],
        [f.street, o.street],
        [plain(f.landmark), o.landmark],
        [f.complex, o.complex],
        [f.housing_class, option(t, "housing_class", o.housing_class)],
        [f.building, option(t, "building", o.building)],
        [f.year, o.year],
        [f.exchange, option(t, "exchange", yes(o.exchange))],
        [plain(f.deposit), o.deposit !== null && money(o.deposit)],
        [f.utilities, option(t, "utilities", o.utilities)],
        [f.available_from, o.available_from?.split("-").reverse().join(".")],
      ]} />
      <Facts rows={[
        [f.rooms, o.rooms],
        [plain(f.area), o.area !== null && t.object.area(decimal(o.area))],
        [plain(f.kitchen_area), o.kitchen_area !== null && t.object.area(decimal(o.kitchen_area))],
        [f.floor, o.floor !== null && t.object.floor(o.floor, o.floors)],
        [f.floors, o.floor === null && o.floors],
        [f.lift, option(t, "lift", yes(o.lift))],
        [f.ceiling, o.ceiling !== null && decimal(o.ceiling)],
        [f.bathroom, option(t, "bathroom", o.bathroom)],
        [f.renovation, option(t, "renovation", o.renovation)],
        [f.furniture, option(t, "furniture", o.furniture)],
      ]} />
    </div>
  );
}
