import { Suspense } from "react";
import { APP_NAME, PREVIEW_TITLE } from "@/lib/app-info";
import type { Metadata } from "next";
import { Inter, Fraunces, Geist_Mono } from "next/font/google";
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
  description: "Manage your Etsy listings in one place.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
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
          <Suspense fallback={null}>{children}</Suspense>
          <Toaster />
        </ThemeProvider>
      </body>
    </html>
  );
}
