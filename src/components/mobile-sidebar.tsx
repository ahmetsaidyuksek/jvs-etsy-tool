"use client";

import Link from "@/components/ui/navigation-link";

import * as React from "react";
import { Menu } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { SidebarNav } from "@/components/app-sidebar";
import type { SidebarProfile } from "@/components/account-menu";
import type { ShopMenuEntry, SwitcherOptions } from "@/components/shop-switcher";
import { useT } from "@/lib/i18n/client";

/** Hamburger button that opens the navigation in a slide-out sheet. Visible below md. */
export function MobileSidebar({profile,switcher,shops,selectedId,legacyBusiness=true,isolated=false}:{profile:SidebarProfile;switcher:SwitcherOptions;shops:ShopMenuEntry[];selectedId:string|null;legacyBusiness?:boolean;isolated?:boolean}) {
  const t = useT();
  const [open, setOpen] = React.useState(false);

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger
        render={
          <Button variant="ghost" size="icon" className="md:hidden" aria-label={t("nav.openMenu")} />
        }
      >
        <Menu className="size-5" />
      </SheetTrigger>
      <SheetContent side="left" className="w-68 p-0">
        <SheetHeader className="border-b px-4 py-3">
          <SheetTitle>
            <Link href={isolated?"/shops":"/"} onClick={() => setOpen(false)}>{t("app.name")}</Link>
          </SheetTitle>
          <SheetDescription className="sr-only">{t("nav.menuDescription")}</SheetDescription>
        </SheetHeader>
        <SidebarNav switcher={switcher} profile={profile} shops={shops} selectedId={selectedId} legacyBusiness={legacyBusiness} isolated={isolated} onNavigate={() => setOpen(false)} />
      </SheetContent>
    </Sheet>
  );
}
