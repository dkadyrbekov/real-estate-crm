import Link from "next/link";
import type { Dict } from "@/i18n";

export function StaffTabs({ t, matches, current }: { t: Dict; matches: number; current: "staff" | "matches" }) {
  return (
    <div className="chips">
      <Link className="chip" href="/crm/staff" aria-current={current === "staff" ? "page" : undefined}>{t.staff.title}</Link>
      <Link className="chip" href="/crm/staff/matches" aria-current={current === "matches" ? "page" : undefined}>{t.owners.matches}, {matches}</Link>
    </div>
  );
}
