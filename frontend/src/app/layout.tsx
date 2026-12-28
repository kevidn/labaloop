import type { Metadata, Viewport } from "next";

import Navbar from "@/components/Navbar";
import ServiceWorkerRegister from "@/components/ServiceWorkerRegister";

import "./globals.css";

export const metadata: Metadata = {
  title: "LabaLoop — Closed-Loop Settlement-to-Live Guardrail",
  description:
    "Audit pencairan dana settlement marketplace, temukan SKU bocor kas, lalu kunci floor price dan strategi live shopping berikutnya.",
  applicationName: "LabaLoop",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    title: "LabaLoop",
    statusBarStyle: "default",
  },
  icons: {
    icon: "/icons/icon-192.png",
    apple: "/icons/icon-192.png",
  },
};

export const viewport: Viewport = {
  themeColor: "#059669",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id">
      <body className="min-h-screen bg-slate-50 text-slate-900 antialiased">
        <ServiceWorkerRegister />
        <Navbar />
        <main className="min-h-[calc(100vh-4rem)]">{children}</main>
      </body>
    </html>
  );
}
