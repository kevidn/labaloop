import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";

import ServiceWorkerRegister from "@/components/ServiceWorkerRegister";

import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

export const metadata: Metadata = {
  title: "LabaLoop — Closed-Loop Settlement-to-Ad Studio",
  description:
    "Audit pencairan dana settlement marketplace, temukan SKU dengan margin tidak sehat, lalu kunci floor price dan generate video iklan AI.",
  applicationName: "LabaLoop",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    title: "LabaLoop",
    statusBarStyle: "default",
  },
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "48x48" },
      { url: "/favicon.svg", type: "image/svg+xml" },
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
    ],
    apple: "/apple-touch-icon.png",
  },
};

export const viewport: Viewport = {
  themeColor: "#061A1C",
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
      <body
        className={`${inter.variable} min-h-screen bg-slate-50 font-sans text-slate-900 antialiased`}
      >
        <ServiceWorkerRegister />
        {children}
      </body>
    </html>
  );
}
