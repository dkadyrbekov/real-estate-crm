import { kk } from "./kk";
import { ru } from "./ru";

export type Dict = typeof ru;
export type Lang = "ru" | "kk";
export type ErrorCode = keyof Dict["errors"];

export const LANG_COOKIE = "lang";
export const isLang = (value: unknown): value is Lang => value === "ru" || value === "kk";
export const getDict = (lang: Lang): Dict => (lang === "kk" ? kk : ru);
