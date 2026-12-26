import type { Metadata } from "next";
import { Wix_Madefor_Display, Wix_Madefor_Text } from "next/font/google";
import { currentLang } from "@/i18n/server";
import "./globals.css";

const display = Wix_Madefor_Display({ subsets: ["latin", "cyrillic", "cyrillic-ext"], weight: "800", variable: "--font-display" });
const text = Wix_Madefor_Text({ subsets: ["latin", "cyrillic", "cyrillic-ext"], variable: "--font-text" });

export const metadata: Metadata = {
  title: "Kvartal",
  description: "Агентство недвижимости в Шымкенте",
  // Убрать, когда у агентства появятся настоящий номер (src/lib/agency.ts) и квартиры.
  robots: { index: false, follow: false },
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang={await currentLang()} className={`${display.variable} ${text.variable}`}>
      <body className="kv">{children}</body>
    </html>
  );
}
