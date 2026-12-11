import type { Metadata } from "next";
import { Noto_Serif_Bengali, Noto_Sans_Bengali } from "next/font/google";
import "./globals.css";
import Header from "@/components/Header";
import GuideProvider from "@/components/GuideProvider";
import LockGate from "@/components/LockGate";

const serifBn = Noto_Serif_Bengali({
  subsets: ["bengali"],
  weight: ["400", "600", "700"],
  variable: "--font-serif-bn",
  display: "swap",
});

const sansBn = Noto_Sans_Bengali({
  subsets: ["bengali"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-sans-bn",
  display: "swap",
});

export const metadata: Metadata = {
  title: "ইন্টারনি প্রেজেন্টেশন মেকার",
  description:
    "মাঠ সংযুক্তি প্রশিক্ষণের প্রেজেন্টেশন তৈরি করুন — শিক্ষার্থীর তথ্য, ১৬টি ইউনিট, ছবি ও ডিজাইন।",
  icons: { icon: "/favicon.svg" },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="bn">
      <body className={`${serifBn.variable} ${sansBn.variable} antialiased`}>
        <GuideProvider>
          <LockGate>
            <Header />
            <main className="mx-auto max-w-6xl px-4 py-6">{children}</main>
            <footer className="pb-8 text-center text-xs text-gray-500">
              মাঠ সংযুক্তি প্রশিক্ষণ ২০২৬ • উপজেলা কৃষি অফিস, ডুমুরিয়া, খুলনা
            </footer>
          </LockGate>
        </GuideProvider>
      </body>
    </html>
  );
}
