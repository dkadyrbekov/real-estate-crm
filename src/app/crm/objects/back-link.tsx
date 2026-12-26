"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/icons";

const KEY = "catalog";

export function rememberCatalog(query: string) {
  try { sessionStorage.setItem(KEY, query); } catch { /* хранилище закрыто: вернёмся в каталог без фильтров */ }
}

/** Назад в каталог с теми же поиском и фильтрами, если они были для той же сделки. */
export function BackLink({ deal, label }: { deal: string; label: string }) {
  const router = useRouter();
  return (
    <Link href={`/crm/objects?deal=${deal}`} className="btn icon soft" aria-label={label} onClick={(event) => {
      let saved: string | null = null;
      try { saved = sessionStorage.getItem(KEY); } catch { return; }
      if (saved === null || (new URLSearchParams(saved).get("deal") ?? "sale") !== deal || event.metaKey || event.ctrlKey || event.shiftKey) return;
      event.preventDefault();
      router.push(`/crm/objects?${saved}`);
    }}><Icon name="back" /></Link>
  );
}
