"use client";

import { Moon, Sun, Sunset } from "lucide-react";
import { useTheme } from "next-themes";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useT } from "@/lib/i18n/client";
import type { TranslationKey } from "@/lib/i18n/types";

const THEMES: { value: string; labelKey: TranslationKey; Icon: typeof Sun | null }[] = [
  { value: "light", labelKey: "header.themeLight", Icon: Sun },
  { value: "dark", labelKey: "header.themeDark", Icon: Moon },
  { value: "sunset", labelKey: "header.themeSunset", Icon: Sunset },
  { value: "system", labelKey: "header.themeSystem", Icon: null },
];

export function ThemeToggle() {
  const { theme = "system", setTheme } = useTheme();
  const t = useT();

  // Etkin simge CSS ile seçilir (sunucu temayı bilmez; JS ile seçmek hidrasyon uyuşmazlığı yaratır).
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="ghost" size="icon" aria-label={t("header.themeSelect")} />}>
        <Sun className="size-5 dark:hidden" />
        <Moon className="hidden size-5 dark:block [.sunset_&]:hidden" />
        <Sunset className="hidden size-5 [.sunset_&]:block" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-36">
        <DropdownMenuRadioGroup value={theme} onValueChange={(v) => setTheme(String(v))}>
          {THEMES.map(({ value, labelKey, Icon }) => (
            <DropdownMenuRadioItem key={value} value={value}>
              {Icon ? <Icon className="size-4" /> : null}
              {t(labelKey)}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
