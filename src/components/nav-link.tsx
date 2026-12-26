"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

type Section = `/crm/${"objects" | "owners" | "clients" | "staff" | "account" | "more"}`;

/** also: разделы, которые на телефоне спрятаны за этой ссылкой. */
export function NavLink({ href, also = [], children }: { href: Section; also?: Section[]; children: ReactNode }) {
  const path = usePathname();
  const current = [href, ...also].some((x) => path.startsWith(x));
  return <Link href={href} aria-current={current ? "page" : undefined}>{children}</Link>;
}
