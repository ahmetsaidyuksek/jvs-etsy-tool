import Link from "next/link";
import { FlaskConical } from "lucide-react";
import { Button } from "@/components/ui/button";

export function MockupLabLink() {
  if (process.env.VERCEL_ENV === "production") return null;
  return <Button nativeButton={false} variant="outline" render={<Link href="/?lab=mockup" prefetch={false}/>}>
    <FlaskConical/> Mockup Lab
  </Button>;
}
