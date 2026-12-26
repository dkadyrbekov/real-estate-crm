// Временная проверка ключей после настройки, убирается следующим PR.
// Считается один раз при сборке: посетитель получает готовый ответ и запросов к OpenAI не вызывает.
export const dynamic = "force-static";

type Check = { status: number; code?: string };

async function check(request: () => Promise<Response>, read?: (body: unknown) => Record<string, unknown>) {
  try {
    const response = await request();
    const body = (await response.json().catch(() => null)) as { error?: { code?: string }; error_code?: string } | null;
    const result: Check & Record<string, unknown> = { status: response.status };
    if (!response.ok) result.code = body?.error?.code ?? body?.error_code;
    return response.ok && read ? { ...result, ...read(body) } : result;
  } catch {
    return { status: 0 };
  }
}

/** Секунда тишины, WAV 16 кГц моно. */
function silence() {
  const data = 32000;
  const wav = Buffer.alloc(44 + data);
  wav.write("RIFF", 0);
  wav.writeUInt32LE(36 + data, 4);
  wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(16000, 24);
  wav.writeUInt32LE(32000, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(data, 40);
  return new Blob([wav], { type: "audio/wav" });
}

export async function GET() {
  if (process.env.VERCEL_ENV !== "production") return Response.json({ skipped: true });

  const supabase = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  const publishable = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "";
  const secret = process.env.SUPABASE_SECRET_KEY ?? "";
  const openai = { Authorization: `Bearer ${process.env.OPENAI_API_KEY ?? ""}` };

  const speech = new FormData();
  speech.set("model", "gpt-transcribe");
  speech.set("file", silence(), "silence.wav");

  const [auth, admin, text, transcribe] = await Promise.all([
    check(
      () => fetch(`${supabase}/auth/v1/settings`, { headers: { apikey: publishable } }),
      (body) => ({ signupClosed: (body as { disable_signup?: boolean }).disable_signup }),
    ),
    check(() =>
      fetch(`${supabase}/auth/v1/admin/users?per_page=1`, {
        headers: { apikey: secret, Authorization: `Bearer ${secret}` },
      }),
    ),
    check(() =>
      fetch("https://api.openai.com/v1/responses", {
        method: "POST",
        headers: { ...openai, "Content-Type": "application/json" },
        body: JSON.stringify({ model: "gpt-6-luna", input: "ok", max_output_tokens: 16 }),
      }),
    ),
    check(() =>
      fetch("https://api.openai.com/v1/audio/transcriptions", { method: "POST", headers: openai, body: speech }),
    ),
  ]);

  return Response.json({ checkedAt: new Date().toISOString(), auth, admin, text, transcribe });
}
