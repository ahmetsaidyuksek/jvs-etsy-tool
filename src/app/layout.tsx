import { APP_NAME, PREVIEW_TITLE } from "@/lib/app-info";
import type { Metadata } from "next";
import { Inter, Fraunces, Geist_Mono } from "next/font/google";
import { Suspense } from "react";
import { LocaleProvider } from "@/lib/i18n/locale-provider";
import { ThemeProvider } from "@/components/theme-provider";
import { Toaster } from "@/components/ui/sonner";
import "./globals.css";

const inter = Inter({
  variable: "--font-sans",
  subsets: ["latin", "latin-ext"],
});

// Basliklar icin serif
const fraunces = Fraunces({
  variable: "--font-fraunces",
  subsets: ["latin", "latin-ext"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: PREVIEW_TITLE ?? APP_NAME,
  description: "Etsy ilanlarınızı tek yerden yönetin.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="tr"
      suppressHydrationWarning
      className={`${inter.variable} ${fraunces.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full bg-background text-foreground">
        {/* Daraltilmis kenar cubugu tercihini ilk boyamadan once uygula (titreme olmasin). */}
        <script dangerouslySetInnerHTML={{ __html: `try{if(localStorage.getItem("sidebar-collapsed")==="1")document.documentElement.dataset.sidebar="collapsed"}catch(e){}` }} />
        <ThemeProvider
          attribute="class"
          defaultTheme="system"
          themes={["light", "dark", "sunset"]}
          storageKey="theme-v2"
          enableSystem
          disableTransitionOnChange
        >
          {/* Dil çerezi okumak dinamiktir (cacheComponents): sağlayıcı Suspense içinde. <html lang> istemcide güncellenir. */}
          <Suspense fallback={null}>
            <LocaleProvider>{children}</LocaleProvider>
          </Suspense>
          <Toaster />
        </ThemeProvider>
      </body>
    </html>
  );
}
