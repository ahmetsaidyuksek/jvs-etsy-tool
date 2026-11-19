import { AppSidebar } from "@/components/app-sidebar";
import { MobileSidebar } from "@/components/mobile-sidebar";
import { CommandPalette } from "@/components/command-palette";
import { LogoutButton } from "@/components/logout-button";
import { ThemeToggle } from "@/components/theme-toggle";
import { TooltipProvider } from "@/components/ui/tooltip";

export default function DashboardLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <TooltipProvider>
      <div className="min-h-screen bg-background">
        <AppSidebar />

        <div className="flex min-h-screen flex-col md:pl-64">
          <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-2 border-b bg-background/80 px-4 backdrop-blur">
            <div className="flex items-center gap-2">
              <MobileSidebar />
              <h2 className="text-base font-semibold">Etsy Listeleme Aracı</h2>
            </div>
            <div className="flex items-center gap-1">
              <CommandPalette />
              <LogoutButton />
              <ThemeToggle />
            </div>
          </header>

          <main className="flex-1 p-4 md:p-6">{children}</main>
        </div>
      </div>
    </TooltipProvider>
  );
}
