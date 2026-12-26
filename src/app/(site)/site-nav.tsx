"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { DEALS, type Deal } from "@/lib/object";

export function SiteNav({ label, names }: { label: string; names: Record<Deal, string> }) {
  const [path, query] = [usePathname(), useSearchParams()];
  const now = path === "/flats" ? (query.get("deal") === "rent" ? "rent" : "sale") : null;
  return <nav aria-label={label}>{DEALS.map((d) => <Link key={d} href={`/flats?deal=${d}`} aria-current={d === now ? "page" : undefined}>{names[d]}</Link>)}</nav>;
}
