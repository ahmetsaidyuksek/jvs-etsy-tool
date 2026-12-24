import { AppSidebar } from "@/components/app-sidebar";
import { MobileSidebar } from "@/components/mobile-sidebar";
import { CommandPalette } from "@/components/command-palette";
import { NotificationBell } from "@/components/notification-bell";
import { SyncPanel } from "@/components/sync/sync-panel";
import { LanguageSwitch } from "@/components/language-switch";
import { ThemeToggle } from "@/components/theme-toggle";
import { AppTitle } from "@/components/app-title";
import { TooltipProvider } from "@/components/ui/tooltip";

export default function DashboardLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <TooltipProvider>
      <div className="min-h-screen">
        <div className="print:hidden">
          <AppSidebar />
        </div>

        <div className="flex min-h-screen flex-col md:pl-(--sidebar-w) print:pl-0">
          <header className="sticky top-0 z-20 flex h-14 print:hidden items-center justify-between gap-2 border-b bg-background/80 px-4 backdrop-blur">
            <div className="flex items-center gap-2">
              <MobileSidebar />
              <AppTitle />
            </div>
            <div className="flex items-center gap-1">
              <CommandPalette />
              <SyncPanel />
              <NotificationBell />
              <LanguageSwitch compact />
              <ThemeToggle />
            </div>
          </header>

          <main className="flex-1 p-4 md:p-6 print:p-0">{children}</main>
        </div>
      </div>
    </TooltipProvider>
  );
}
