import { LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { logoutAction } from "@/app/login/actions";

export function LogoutButton() {
  return (
    <form action={logoutAction}>
      <Button type="submit" variant="ghost" size="sm" aria-label="Çıkış Yap">
        <LogOut />
        <span className="hidden sm:inline">Çıkış Yap</span>
      </Button>
    </form>
  );
}
