import "pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css";
import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "하루모아",
  description: "일정, 할 일, 메모와 하루 기록을 모아보는 개인 캘린더",
  icons: {
    icon: { url: "/icons/harumoara-192.png", sizes: "192x192", type: "image/png" },
    apple: { url: "/icons/harumoara-180.png", sizes: "180x180", type: "image/png" },
  },
};

export const viewport: Viewport = {
  colorScheme: "light dark",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#0f1218" },
  ],
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="ko"><body>{children}</body></html>;
}
