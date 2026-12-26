import { randomInt } from "node:crypto";

// Без похожих знаков: пароль часто перепечатывают с телефона.
const ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";

/** 12 случайных знаков группами по четыре, около 59 бит. */
export function tempPassword(): string {
  const chars = Array.from({ length: 12 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
  return chars.match(/.{4}/g)!.join("-");
}
