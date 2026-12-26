import type { ReactNode } from "react";
import { currentLang } from "@/i18n/server";
import { Logo } from "./icons";
import { LangSwitch } from "./lang-switch";

/** Экран до входа: одна карточка по центру. */
export async function Gate({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="gate">
      <div className="box">
        <Logo size={40} />
        <h1>{title}</h1>
        {children}
      </div>
      <LangSwitch lang={await currentLang()} />
    </main>
  );
}
