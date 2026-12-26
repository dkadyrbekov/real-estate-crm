import type { Dict } from "@/i18n";
import { money, type Deal, type Status } from "./object";

type File = "photo" | "video" | "document" | "link";
type Event =
  | { event: "created"; data: object }
  | { event: "price"; data: { from: number; to: number } }
  | { event: "status"; data: { to: Status } }
  | { event: "shared"; data: { to: boolean } }
  | { event: "agent"; data: { to: string } }
  | { event: "fields"; data: { fields: string[] } }
  | { event: `${File}_${"added" | "removed"}`; data: { count: number } };
export type Change = Event & { id: number; actor_id: string | null; actor_name: string | null; created_at: string };

/** Что изменилось, одной фразой. Значения адреса, хозяина и окончательной цены база в историю не пишет. */
export function changeText(t: Dict, deal: Deal, change: Event): string {
  const h = t.object.history;
  switch (change.event) {
    case "created": return h.created;
    case "price": return (change.data.to < change.data.from ? h.cheaper : h.dearer)(money(change.data.from), money(change.data.to));
    case "status": return `${t.object.statusLabel}: ${(change.data.to === "closed" ? t.object.status.closed[deal] : t.object.status[change.data.to]).toLowerCase()}`;
    case "shared": return change.data.to ? h.shared : h.unshared;
    case "agent": return h.agent(change.data.to);
    case "fields": {
      const names: Record<string, string> = { ...t.object.f, owner: t.object.owner };
      return h.fields(change.data.fields.map((key) => (names[key] ?? key).replace(/,.*/, "").toLowerCase()).sort().join(", "));
    }
    default: {
      const [kind, what] = change.event.split("_") as [File, "added" | "removed"];
      return `${h[what][kind]}: ${change.data.count}`;
    }
  }
}
