import type { Metadata } from "next";
import localFont from "next/font/local";
import { site } from "@/config/site";
import "./globals.css";

const anton = localFont({
  src: "../../node_modules/@fontsource/anton/files/anton-latin-400-normal.woff2",
  variable: "--anton",
  weight: "400",
});
const space = localFont({
  src: "../../node_modules/@fontsource-variable/space-grotesk/files/space-grotesk-latin-wght-normal.woff2",
  variable: "--space-grotesk",
  weight: "300 700",
});
const plex = localFont({
  src: "../../node_modules/@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-500-normal.woff2",
  variable: "--plex-mono",
  weight: "500",
});

export const metadata: Metadata = {
  title: site.title,
  description: `Technology festival organized by ${site.organizer}.`,
  icons: { icon: "/branding/favicon.svg" },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${anton.variable} ${space.variable} ${plex.variable}`}>
      <body>{children}</body>
    </html>
  );
}
