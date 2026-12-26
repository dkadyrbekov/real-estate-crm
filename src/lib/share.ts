import type { Dict } from "@/i18n";
import type { Deal } from "./object";
import { priceText, summary, whereText } from "./object-text";

export const whatsapp = (text: string, phone = "") => `https://wa.me/${phone.replace("+", "")}?text=${encodeURIComponent(text)}`;

type Flat = { id: number; deal: Deal; price: number; rooms: number; area: number | null; floor: number | null; floors: number | null; district: string; complex: string | null; landmark: string | null };

/** Сообщение клиенту со ссылкой на сайт. Улицы в нём нет, она только для сотрудников. Без телефона получателя выбирают в WhatsApp. */
export const shareLink = (t: Dict, o: Flat, site: string, phone?: string) =>
  whatsapp([
    `${summary(t, o)}${o.floor === null ? "" : `, ${t.object.floor(o.floor, o.floors)}`}`,
    whereText(t, { district: o.district, complex: o.complex, landmark: o.landmark }), priceText(t, o), `${site}/flats/${o.id}`,
  ].join("\n"), phone);
