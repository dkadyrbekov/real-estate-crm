/** По этой cookie сайт узнаёт браузер. Скрипту на странице она не видна, в базе лежит только её хэш. */
export const DEVICE_COOKIE = "kv_device";

export const deviceCookie = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax",
  path: "/",
  // Браузеры не хранят дольше 400 дней: proxy продлевает при каждом заходе в CRM.
  maxAge: 400 * 24 * 60 * 60,
} as const;
