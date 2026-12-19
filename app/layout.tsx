import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "LAPORAN QUALITY CONTROL REPLANTING",
  description: "Inspeksi QC replanting yang tersinkron dari mobile ke dashboard web.",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: "/favicon.svg",
    shortcut: "/favicon.svg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id">
      <body className="antialiased">{children}</body>
    </html>
  );
}
