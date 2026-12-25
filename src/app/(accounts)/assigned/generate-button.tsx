"use client";
import { useFormStatus } from "react-dom";
export function GenerateButton({idle,pending}:{idle:string;pending:string}){
  const status=useFormStatus();
  return <button disabled={status.pending} className="rounded-md bg-primary text-primary-foreground px-4 py-2 disabled:opacity-50">{status.pending?pending:idle}</button>;
}
