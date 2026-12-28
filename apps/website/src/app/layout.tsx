import type { Metadata } from "next";
import { Geist, Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const geist = Geist({ subsets: ["latin"], variable: "--font-geist" });
const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });
const mono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-mono" });

export const metadata: Metadata = {
  title: "Infinite — Never-Stop Autonomous Agent + Approval Firewall",
  description:
    "Give one goal and a budget. Infinite runs on its own persistent Fly.io Sprite, checks its own quality, pauses at the Approval Firewall, and archives verified proof in Box.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${geist.variable} ${inter.variable} ${mono.variable}`}
    >
      <body
        suppressHydrationWarning
        className="font-sans antialiased bg-[#f7f6f2] text-[#1c1b18] selection:bg-[#0064d4]/15 selection:text-[#1c1b18]"
      >
        {children}
      </body>
    </html>
  );
}
