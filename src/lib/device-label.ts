const SYSTEMS: [RegExp, string][] = [
  [/iPhone/, "iPhone"], [/iPad/, "iPad"], [/Android/, "Android"], [/Windows/, "Windows"], [/Mac OS X/, "Mac"], [/CrOS/, "ChromeOS"], [/Linux/, "Linux"],
];
const BROWSERS: [RegExp, string][] = [
  [/YaBrowser/, "Яндекс Браузер"], [/SamsungBrowser/, "Samsung Internet"], [/Edg/, "Edge"], [/OPR|Opera/, "Opera"], [/Firefox|FxiOS/, "Firefox"],
  [/Chrome|CriOS/, "Chrome"], [/Safari/, "Safari"],
];
const find = (list: [RegExp, string][], ua: string) => list.find(([pattern]) => pattern.test(ua))?.[1];

/** «Chrome, Windows»: по этой подписи администратор узнаёт устройство. */
export function deviceLabel(userAgent: string | null): string {
  const ua = userAgent ?? "";
  return [find(BROWSERS, ua), find(SYSTEMS, ua)].filter(Boolean).join(", ") || "Неизвестное устройство";
}
