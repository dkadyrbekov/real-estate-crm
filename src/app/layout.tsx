import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Kvartal",
  description: "Агентство недвижимости в Шымкенте",
  // Убрать, когда откроется публичный каталог.
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ru">
      <body>{children}</body>
    </html>
  );
}
