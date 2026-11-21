"use client";

import { Moon, Sun, Zap } from "lucide-react";
import { useTheme } from "next-themes";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

const THEMES = [
  { value: "light", label: "Açık", Icon: Sun },
  { value: "dark", label: "Koyu", Icon: Moon },
  { value: "cyberpunk", label: "Cyberpunk", Icon: Zap },
  { value: "system", label: "Sistem", Icon: null },
] as const;

export function ThemeToggle() {
  const { theme = "system", setTheme } = useTheme();

  // Etkin simge CSS ile seçilir (sunucu temayı bilmez; JS ile seçmek hidrasyon uyuşmazlığı yaratır).
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="ghost" size="icon" aria-label="Tema seç" />}>
        <Sun className="size-5 dark:hidden" />
        <Moon className="hidden size-5 dark:block cyberpunk:hidden" />
        <Zap className="hidden size-5 cyberpunk:block" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-36">
        <DropdownMenuRadioGroup value={theme} onValueChange={(v) => setTheme(String(v))}>
          {THEMES.map(({ value, label, Icon }) => (
            <DropdownMenuRadioItem key={value} value={value}>
              {Icon ? <Icon className="size-4" /> : null}
              {label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
