import { formatPhone, parsePhone } from "./phone";

// Контакт из телефонной книги: выбран в телефоне или прочитан из файла .vcf.

export type PickedContact = { first_name: string; last_name: string; phone: string; phone2: string };

/** Два слова: имя и фамилия. Остальное («Марат 2-комн Нурсат») целиком в имя: угадывать фамилию нельзя. */
function splitName(name: string): [string, string] {
  const words = name.trim().split(/\s+/);
  return words.length === 2 ? [words[0]!, words[1]!] : [words.join(" "), ""];
}

/** Казахстанские номера без повторов, сначала они. Если таких нет, показываем что есть: человек исправит. */
export function toContact(name: string | [first: string, last: string], tels: string[]): PickedContact {
  const [first, last] = typeof name === "string" ? splitName(name) : name;
  const good = [...new Set(tels.map(parsePhone).filter((phone) => phone !== null))].map(formatPhone);
  return { first_name: first.trim().slice(0, 60), last_name: last.trim().slice(0, 60), phone: good[0] ?? tels[0]?.trim() ?? "", phone2: good[1] ?? "" };
}

/** Первый контакт из файла, которым делится iPhone (vCard 3.0). Не контакт: null. */
export function parseVcard(text: string): PickedContact | null {
  if (!/^\uFEFF?BEGIN:VCARD/i.test(text.trim())) return null;
  const card = text.split(/END:VCARD/i)[0]!.replace(/\r?\n[ \t]/g, "");
  const plain = (value: string) => value.replace(/\\n/gi, " ").replace(/\\(.)/g, "$1").trim();
  const values = (key: string) => [...card.matchAll(new RegExp(`^(?:[\\w-]+\\.)?${key}(?:;[^:\\r\\n]*)?:(.*)$`, "gim"))].map((m) => m[1]!.trim());
  const [last = "", first = ""] = (values("N")[0] ?? "").split(/(?<!\\);/).map(plain);
  const tels = values("TEL").map((tel) => plain(tel).replace(/^tel:/i, ""));
  return toContact(first || last ? [first, last] : plain(values("FN")[0] ?? ""), tels);
}
