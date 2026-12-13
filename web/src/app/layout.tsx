import type { Metadata } from "next";
import {
  JetBrains_Mono,
  Noto_Sans_Bengali,
  Noto_Sans_Devanagari,
  Noto_Sans_Kannada,
  Noto_Sans_Tamil,
  Noto_Sans_Telugu,
  Plus_Jakarta_Sans,
} from "next/font/google";
import "./globals.css";
import { Navbar } from "@/components/Navbar";
import { JudgeGuide } from "@/components/JudgeGuide";

const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-latin",
  weight: ["400", "500", "600", "700", "800"],
});
const jetbrains = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono-code",
  weight: ["400", "500", "600", "700"],
});
const notoDeva = Noto_Sans_Devanagari({ subsets: ["devanagari"], variable: "--font-deva", weight: ["400", "500", "600", "700"] });
const notoBeng = Noto_Sans_Bengali({ subsets: ["bengali"], variable: "--font-beng", weight: ["400", "500", "600", "700"] });
const notoTaml = Noto_Sans_Tamil({ subsets: ["tamil"], variable: "--font-taml", weight: ["400", "500", "600", "700"] });
const notoTelu = Noto_Sans_Telugu({ subsets: ["telugu"], variable: "--font-telu", weight: ["400", "500", "600", "700"] });
const notoKnda = Noto_Sans_Kannada({ subsets: ["kannada"], variable: "--font-knda", weight: ["400", "500", "600", "700"] });

export const metadata: Metadata = {
  title: "BhashaKit — Make any app speak Bharat",
  description:
    "Deterministic Indian language localization for web, Flutter, and Android apps with Adaption multi-model chrF MBR consensus and automated placeholder safety.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html
      lang="en"
      className={`${jakarta.variable} ${jetbrains.variable} ${notoDeva.variable} ${notoBeng.variable} ${notoTaml.variable} ${notoTelu.variable} ${notoKnda.variable}`}
    >
      <body className="min-h-screen overflow-x-clip bg-[#F8F7F4] text-[#141413] antialiased selection:bg-[#C84B1F]/15 selection:text-[#141413]">
        <Navbar />
        <main className="mx-auto max-w-[1380px] px-4 py-6 sm:px-6 sm:py-9 lg:px-8 xl:px-10">{children}</main>
        <JudgeGuide />
      </body>
    </html>
  );
}
