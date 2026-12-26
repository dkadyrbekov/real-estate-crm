"use client";

import { useSyncExternalStore } from "react";

/** Токен идёт после «#»: эту часть адреса браузер не отправляет, и она не попадает в журналы сервера. */
export function TokenField() {
  const token = useSyncExternalStore(() => () => {}, () => window.location.hash.slice(1), () => "");
  return <input type="hidden" name="token" value={token} readOnly />;
}
