import type { Metadata, Viewport } from "next";
import "./globals.css";
import { AppProviders } from "@/components/shared/providers";

export const metadata: Metadata = {
  title: "BeatIQ — Retail Field Sales & Visit Intelligence",
  description: "Right Outlet. Right Conversation. Reliable Evidence.",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "BeatIQ",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#0f172a",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-slate-50 text-slate-900">
        <AppProviders>{children}</AppProviders>
      </body>
    </html>
  );
}
