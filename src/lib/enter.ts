import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { cookies, headers } from "next/headers";
import type { ErrorCode } from "@/i18n";
import { DEVICE_COOKIE, deviceCookie } from "./device-cookie";
import { deviceLabel } from "./device-label";
import { authEmail } from "./phone";
import { supabaseGuest, supabaseServer, supabaseUser } from "./supabase";

export const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");

const sessionId = (jwt: string): string => JSON.parse(Buffer.from(jwt.split(".")[1]!, "base64url").toString()).session_id;

/** Проверяет пароль, не давая сессию браузеру. Считает ошибки по адресу. */
export async function checkPassword(phone: string, password: string) {
  const head = await headers();
  const ip = head.get("x-real-ip") ?? head.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  const server = supabaseServer();
  const attempt = await server.rpc("login_attempt", { p_ip_hash: sha256(ip) });
  if (attempt.error) return { error: "failed" as const };
  if (attempt.data === null) return { error: "tooMany" as const };

  const { data, error } = await supabaseGuest().auth.signInWithPassword({ email: authEmail(phone), password });
  if (error) {
    if (error.code === "invalid_credentials") return { error: "wrong" as const };
    return { error: error.status === 429 ? ("tooMany" as const) : ("failed" as const) };
  }
  await server.rpc("login_succeeded", { p_attempt: attempt.data });
  return { session: data.session, userId: data.user.id };
}

/** Вход: пароль, затем место для устройства, и только потом сессия в cookies. */
export async function enter(phone: string, password: string): Promise<"ok" | "denied" | ErrorCode> {
  const checked = await checkPassword(phone, password);
  if ("error" in checked) return checked.error!;

  const store = await cookies();
  const token = store.get(DEVICE_COOKIE)?.value ?? randomBytes(32).toString("base64url");
  const { data, error } = await supabaseServer().rpc("register_device", {
    p_user: checked.userId,
    p_session: sessionId(checked.session.access_token),
    p_token_hash: sha256(token),
    p_label: deviceLabel((await headers()).get("user-agent")),
  });
  if (error) return "failed";
  if (data !== "ok") return data === "denied" ? "denied" : "closed";

  const set = await (await supabaseUser()).auth.setSession(checked.session);
  if (set.error) return "failed";
  store.set(DEVICE_COOKIE, token, deviceCookie);
  return "ok";
}
