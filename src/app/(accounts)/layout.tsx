import type { ReactNode } from "react";
import { AppTitle } from "@/components/app-title";
import { LanguageSwitch } from "@/components/language-switch";
import { ThemeToggle } from "@/components/theme-toggle";

/** Deliberately separate from the owner-only dashboard, including its alerts and sync actions. */
export default function AccountsLayout({ children }: { children: ReactNode }) {
  return <div className="min-h-screen">
    <header className="border-b bg-background px-5 py-3 flex items-center justify-between">
      <AppTitle />
      <div className="flex items-center gap-2"><LanguageSwitch compact /><ThemeToggle /></div>
    </header>
    <main className="mx-auto max-w-5xl p-4 md:p-8">{children}</main>
  </div>;
}
