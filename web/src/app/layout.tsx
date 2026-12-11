import type { Metadata } from "next";
import {
  Noto_Sans,
  Noto_Sans_Bengali,
  Noto_Sans_Devanagari,
  Noto_Sans_Kannada,
  Noto_Sans_Tamil,
  Noto_Sans_Telugu,
} from "next/font/google";
import "./globals.css";
import { Navbar } from "@/components/Navbar";

const notoSans = Noto_Sans({ subsets: ["latin"], variable: "--font-latin", weight: ["400", "500", "600", "700"] });
const notoDeva = Noto_Sans_Devanagari({ subsets: ["devanagari"], variable: "--font-deva", weight: ["400", "500", "600", "700"] });
const notoBeng = Noto_Sans_Bengali({ subsets: ["bengali"], variable: "--font-beng", weight: ["400", "500", "600", "700"] });
const notoTaml = Noto_Sans_Tamil({ subsets: ["tamil"], variable: "--font-taml", weight: ["400", "500", "600", "700"] });
const notoTelu = Noto_Sans_Telugu({ subsets: ["telugu"], variable: "--font-telu", weight: ["400", "500", "600", "700"] });
const notoKnda = Noto_Sans_Kannada({ subsets: ["kannada"], variable: "--font-knda", weight: ["400", "500", "600", "700"] });

export const metadata: Metadata = {
  title: "BhashaKit — Make any app speak Bharat",
  description: "One-click Indian language localization for web and Android apps with automated placeholder & script checks.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html
      lang="en"
      className={`${notoSans.variable} ${notoDeva.variable} ${notoBeng.variable} ${notoTaml.variable} ${notoTelu.variable} ${notoKnda.variable}`}
    >
      <body className="min-h-screen bg-slate-50 text-slate-900 antialiased">
        <Navbar />
        <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">{children}</main>
      </body>
    </html>
  );
}
