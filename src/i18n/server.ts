import "server-only";
import { cookies } from "next/headers";
import { cache } from "react";
import { getDict, isLang, LANG_COOKIE, type Lang } from ".";

export const currentLang = cache(async (): Promise<Lang> => {
  const value = (await cookies()).get(LANG_COOKIE)?.value;
  return isLang(value) ? value : "ru";
});

export const dict = async () => getDict(await currentLang());
