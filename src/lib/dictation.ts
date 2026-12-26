import { formatPhone, parsePhone } from "./phone";
import { CHOICES, LISTS, parseObject, toValues, type Deal, type Field, type ListField, type TextField, type Values } from "./object";

// Диктовка: как услышанное ложится в форму. Что просим у модели, в dictation-prompt.ts.

export const NUMBERS = ["rooms", "floor", "floors", "area", "kitchen_area", "year", "ceiling", "price", "final_price", "deposit"] as const;
export const TEXTS = ["complex", "street", "landmark", "house", "entrance", "flat", "owner_first_name", "owner_last_name", "owner_phone", "owner_phone2", "available_from", "description", "note"] as const;
export const FIELDS = [...Object.keys(CHOICES), ...NUMBERS, ...TEXTS] as TextField[];
export const LIST_FIELDS = Object.keys(LISTS) as ListField[];

export type Heard = Record<string, unknown> & { deal: Deal | null; has: Record<ListField, string[]>; has_not: Record<ListField, string[]>; unsure: string[] };
export type Dictated = { patch: Partial<Values>; filled: Field[]; check: Field[] };

/** Накладывает услышанное на форму: меняется только то, о чём агент сказал. */
export function applyHeard(now: Values, heard: Heard, canChangeDeal: boolean): Dictated {
  const patch: Partial<Values> = {};
  if (canChangeDeal && heard.deal && heard.deal !== now.deal) patch.deal = heard.deal;
  const given = Object.fromEntries(FIELDS.flatMap((key) => {
    const value = heard[key];
    return typeof value === "number" || (typeof value === "string" && value.trim()) ? [[key, typeof value === "string" ? value.trim() : value]] : [];
  }));
  const text = toValues({ deal: patch.deal ?? now.deal, ...given });
  const filled: Field[] = [];
  for (const key of Object.keys(given) as TextField[]) {
    patch[key] = text[key];
    // Неполный телефон показываем как услышан: человек увидит и поправит.
    if (key === "owner_phone" || key === "owner_phone2") patch[key] = formatPhone(parsePhone(text[key]) ?? "") || text[key];
    // Описание и заметку дополняем: набранное руками диктовка не стирает.
    if ((key === "description" || key === "note") && now[key].trim()) patch[key] = now[key].includes(text[key]) ? now[key] : `${now[key].trimEnd()}\n${text[key]}`;
    filled.push(key);
  }
  for (const key of LIST_FIELDS) {
    const [plus, minus] = [heard.has?.[key] ?? [], heard.has_not?.[key] ?? []];
    const next = (LISTS[key] as readonly string[]).filter((x) => (now[key].includes(x) || plus.includes(x)) && !minus.includes(x));
    if (next.join() !== now[key].join()) {
      patch[key] = next;
      filled.push(key);
    }
  }
  // Поля другой сделки parseObject отбросит, поэтому и показывать их нечего.
  const { data, errors } = parseObject({ ...now, ...patch });
  const visible = filled.filter((key) => key in data);
  for (const key of filled) if (!visible.includes(key)) delete patch[key];
  return { patch, filled: visible, check: visible.filter((key) => heard.unsure?.includes(key) || (errors[key] && errors[key] !== "required")) };
}
