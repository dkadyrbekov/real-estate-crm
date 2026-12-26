import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { DEVICE_COOKIE, deviceCookie } from "@/lib/device-cookie";

/** Продлевает сессию и cookie устройства. Доступ здесь не проверяется: это делают страницы и база. */
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (all, headers) => {
          for (const { name, value } of all) request.cookies.set(name, value);
          response = NextResponse.next({ request });
          for (const { name, value, options } of all) response.cookies.set(name, value, options);
          for (const [name, value] of Object.entries(headers ?? {})) response.headers.set(name, value);
        },
      },
    },
  );
  // Именно этот вызов обновляет истёкший токен.
  await supabase.auth.getClaims();
  const device = request.cookies.get(DEVICE_COOKIE)?.value;
  // Только при открытии страницы: ответ на действие сам ставит cookie, и две записи спорили бы.
  if (device && request.method === "GET") response.cookies.set(DEVICE_COOKIE, device, deviceCookie);
  return response;
}

export const config = { matcher: ["/crm/:path*", "/login/:path*"] };
