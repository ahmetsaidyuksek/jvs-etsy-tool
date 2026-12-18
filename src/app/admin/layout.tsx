import { PREVIEW_TITLE } from "@/lib/app-info";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: PREVIEW_TITLE ?? "Administration",
  robots: { index: false, follow: false, nocache: true },
};

// Dashboard (sidebar) layout'undan bagimsiz: yalnizca kok layout'u kullanir.
export default function AdminLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <main className="mx-auto min-h-screen w-full max-w-7xl p-4 md:p-6">
      {children}
    </main>
  );
}
