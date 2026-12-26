"use server";

import { cookies } from "next/headers";
import { isLang, LANG_COOKIE } from "@/i18n";

export async function setLang(data: FormData) {
  const lang = data.get("lang");
  if (isLang(lang)) (await cookies()).set(LANG_COOKIE, lang, { path: "/", sameSite: "lax", maxAge: 400 * 24 * 60 * 60 });
}
