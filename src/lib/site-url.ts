import "server-only";
import { headers } from "next/headers";

/** Адрес, по которому открыли сайт: домен может смениться, ссылки для клиентов останутся верными. */
export async function siteUrl(): Promise<string> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  return `${/^(localhost|127\.)/.test(host) ? "http" : "https"}://${host}`;
}
