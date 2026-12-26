import type { Heard } from "@/lib/dictation";
import { currentStaff } from "@/lib/access";
import { transcribe, understand } from "@/lib/openai";
import { supabaseUser } from "@/lib/supabase";
import { MAX_BYTES } from "@/lib/voice-limits";

export const maxDuration = 120;

export type DictateFail = "access" | "quota" | "empty" | "service";
export type DictateAnswer = { text: string; heard: Heard } | { error: DictateFail };

const answer = (body: DictateAnswer, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

/** Запись превращается в поля формы. Ни звук, ни текст здесь не сохраняются. */
export async function POST(request: Request) {
  const me = await currentStaff();
  if (!me || me.must_change_password) return answer({ error: "access" }, 401);
  if (Number(request.headers.get("content-length")) > MAX_BYTES + 10_000) return answer({ error: "service" }, 413);
  const form = await request.formData().catch(() => null);
  const audio = form?.get("audio");
  if (!(audio instanceof File) || audio.size > MAX_BYTES || !/^(audio|video)\/(webm|mp4)/.test(audio.type)) return answer({ error: "service" }, 400);
  if (audio.size === 0) return answer({ error: "empty" }, 422);

  // Распознавание платное: без отметки в базе к нему не идём.
  const { error } = await (await supabaseUser()).rpc("start_dictation");
  if (error) return error.message === "too_many_dictations" ? answer({ error: "quota" }, 429) : answer({ error: error.code === "42501" ? "access" : "service" }, 403);

  try {
    // Формат OpenAI узнаёт по имени файла.
    const text = await transcribe(new File([audio], audio.type.includes("mp4") ? "voice.mp4" : "voice.webm", { type: audio.type }));
    if (!text) return answer({ error: "empty" }, 422);
    return answer({ text, heard: await understand(text, form?.get("deal") === "rent" ? "rent" : "sale") });
  } catch (cause) {
    console.error("Диктовка:", cause instanceof Error ? cause.message : "неизвестная ошибка");
    return answer({ error: "service" }, 502);
  }
}
