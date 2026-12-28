import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });
const mono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-mono" });

export const metadata: Metadata = {
  title: "Infinite — Autonomous Agent Workspace",
  description:
    "Give one instruction and a hard budget. Infinite plans, builds on its own Fly.io Sprite, checks quality, asks your approval on risky actions, and saves verified proof in Box.",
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
      className={`${inter.variable} ${mono.variable}`}
    >
      <body
        suppressHydrationWarning
        className="font-sans antialiased bg-[var(--bg-app)] text-[var(--ink-primary)]"
      >
        {children}
      </body>
    </html>
  );
}
