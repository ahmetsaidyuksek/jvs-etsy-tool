import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

export function EtsyNotice({ title, description }: { title: string; description: string }) {
  return (
    <Card>
      <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <p className="font-medium">{title}</p>
          <p className="text-sm text-muted-foreground">{description}</p>
        </div>
        <Link href="/settings" className={buttonVariants({ variant: "outline" })}>
          Ayarlara git
        </Link>
      </CardContent>
    </Card>
  );
}
