"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Icon } from "./icons";

/** Каталогов два, у CRM и у сайта, и каждый помнит свои фильтры. */
export type Catalog = "/crm/objects" | "/flats";

export function rememberCatalog(catalog: Catalog, query: string) {
  try { sessionStorage.setItem(catalog, query); } catch { /* хранилище закрыто: вернёмся в каталог без фильтров */ }
}

/** Назад в каталог с теми же поиском и фильтрами, если они были для той же сделки. */
export function BackLink({ catalog, deal, label, text = false }: { catalog: Catalog; deal: string; label: string; text?: boolean }) {
  const router = useRouter();
  return (
    <Link href={`${catalog}?deal=${deal}`} className={text ? "backlink" : "btn icon soft"} aria-label={text ? undefined : label} onClick={(event) => {
      let saved: string | null = null;
      try { saved = sessionStorage.getItem(catalog); } catch { return; }
      if (saved === null || (new URLSearchParams(saved).get("deal") ?? "sale") !== deal || event.metaKey || event.ctrlKey || event.shiftKey) return;
      event.preventDefault();
      router.push(`${catalog}?${saved}`);
    }}><Icon name="back" />{text && label}</Link>
  );
}
