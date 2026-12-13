import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "DUB BURGER",
  description: "قائمة دوب بركر والطلبات",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ar" dir="rtl">
      <body>{children}</body>
    </html>
  );
}
