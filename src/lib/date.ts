import type { Lang } from "@/i18n";

/** «24 декабря», для прошлых лет с годом. По времени Шымкента. */
export function shortDate(iso: string, lang: Lang): string {
  const at = new Date(iso);
  const year = at.getFullYear() === new Date().getFullYear() ? undefined : "numeric";
  return at.toLocaleDateString(lang === "kk" ? "kk-KZ" : "ru-RU", { day: "numeric", month: "long", year, timeZone: "Asia/Almaty" });
}

/** «24 дек., 16:20», для прошлых лет с годом. */
export function shortTime(iso: string, lang: Lang): string {
  const at = new Date(iso);
  const year = at.getFullYear() === new Date().getFullYear() ? undefined : "numeric";
  return at.toLocaleString(lang === "kk" ? "kk-KZ" : "ru-RU", { day: "numeric", month: "short", year, hour: "2-digit", minute: "2-digit", timeZone: "Asia/Almaty" });
}
