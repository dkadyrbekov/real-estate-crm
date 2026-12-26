import "server-only";
import type { Heard } from "./dictation";
import { instructions, SCHEMA } from "./dictation-prompt";
import type { Deal } from "./object";

// Запись и текст нигде не храним: OpenAI получает их на один запрос, store выключен.

const LISTEN = "gpt-transcribe";
const THINK = "gpt-6.1-terra";
/** Местные слова, которые распознавание иначе путает. */
const WORDS = ["Шымкент", "Абайский", "Аль-Фарабийский", "Енбекшинский", "Каратауский", "Туранский", "Қаратау ауданы", "Еңбекші ауданы", "Әл-Фараби ауданы", "Тұран ауданы",
  "Нурсат", "Самал", "Шымсити", "Тауке хана", "Байтурсынова", "Кунаева", "Республики", "акимат", "ЖК", "мкр", "ықшамаудан", "малосемейка", "обком", "105 серия", "77 серия", "бөлмелі", "қабат", "пәтер", "жөндеу", "жиһаз", "иесі"];

async function call(path: string, init: RequestInit): Promise<Record<string, unknown>> {
  const key = process.env.OPENAI_API_KEY;
  if (!key) throw new Error("Нет переменной OPENAI_API_KEY");
  const response = await fetch(`${process.env.OPENAI_BASE_URL ?? "https://api.openai.com/v1"}${path}`, {
    ...init, headers: { ...init.headers, Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(50_000),
  });
  // Тело ответа не пишем в журнал: в нём может быть сказанное агентом.
  if (!response.ok) throw new Error(`OpenAI ${path}: ${response.status}`);
  return response.json();
}

export async function transcribe(audio: File): Promise<string> {
  const form = new FormData();
  form.append("model", LISTEN);
  form.append("file", audio);
  form.append("prompt", "Агент недвижимости в Шымкенте описывает квартиру: адрес, этаж, площадь, цену в тенге, имя и телефон хозяина. Говорит по-русски, по-казахски или вперемешку.");
  for (const word of WORDS) form.append("keywords[]", word);
  for (const lang of ["ru", "kk"]) form.append("languages[]", lang);
  const { text } = await call("/audio/transcriptions", { method: "POST", body: form });
  return typeof text === "string" ? text.trim() : "";
}

export async function understand(text: string, deal: Deal): Promise<Heard> {
  const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Almaty" });
  const answer = await call("/responses", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: THINK, store: false, reasoning: { effort: "low" },
      instructions: instructions(deal, today), input: text,
      text: { format: { type: "json_schema", name: "object", strict: true, schema: SCHEMA } },
    }),
  });
  const parts = (answer.output as { content?: { type: string; text?: string }[] }[]).flatMap((x) => x.content ?? []);
  const json = parts.find((x) => x.type === "output_text")?.text;
  if (!json) throw new Error("OpenAI /responses: пустой ответ");
  try {
    return JSON.parse(json) as Heard;
  } catch {
    // Сообщение JSON.parse цитирует текст, в журнале ему не место.
    throw new Error("OpenAI /responses: ответ оборван");
  }
}
