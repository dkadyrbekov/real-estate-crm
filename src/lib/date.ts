import type { Lang } from "@/i18n";

/** «24 декабря», для прошлых лет с годом. По времени Шымкента. */
export function shortDate(iso: string, lang: Lang): string {
  const at = new Date(iso);
  const year = at.getFullYear() === new Date().getFullYear() ? undefined : "numeric";
  return at.toLocaleDateString(lang === "kk" ? "kk-KZ" : "ru-RU", { day: "numeric", month: "long", year, timeZone: "Asia/Almaty" });
}
