import type { Metadata, Viewport } from "next";

import ServiceWorkerRegister from "@/components/ServiceWorkerRegister";
import Sidebar from "@/components/Sidebar";

import "./globals.css";

export const metadata: Metadata = {
  title: "LabaLoop — Closed-Loop Settlement-to-Live Guardrail",
  description:
    "Audit pencairan dana settlement marketplace, temukan SKU dengan margin tidak sehat, lalu kunci floor price dan strategi live shopping berikutnya.",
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
        <Sidebar />
        <div className="min-h-screen lg:pl-64">
          <main className="min-h-screen pt-14 lg:pt-0">{children}</main>
        </div>
      </body>
    </html>
  );
}
