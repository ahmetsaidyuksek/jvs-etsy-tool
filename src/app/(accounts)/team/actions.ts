"use server";

import {revalidatePath} from "next/cache";
import {requireAccountSession,requestIp} from "@/lib/auth";
import {verifySensitiveAction} from "@/lib/auth/mfa";
import {allowAuthAttempt} from "@/lib/auth/store";
import {normalizeEmail} from "@/lib/auth/password";
import {getLocale} from "@/lib/i18n/server";
import {delivery} from "@/lib/team/delivery";
import {issueInvitation} from "@/lib/team/invite";
import {changeTeam,operation} from "@/lib/team/management";

export async function updateTeam(payload:unknown,code:string) {
  const session = await requireAccountSession();
  const parsed = operation.safeParse(payload);
  if (session.role !== "owner" || !session.emailVerified || !session.mfaVerifiedAt || !parsed.success) return "error";
  const input = parsed.data;
  if(!await allowAuthAttempt(await requestIp()) || !await verifySensitiveAction(session,code)) return "error";
  let result: "ok"|"sent"|"error"|"delivery" = "ok";
  try {
    if (input.action === "invite") {
      const email = normalizeEmail(input.email);
      if(!email) return "error";
      await issueInvitation(session,email,input.scope,delivery(session,email,await getLocale()));
      result = "sent";
    } else await changeTeam(session,input);
  } catch(error) {
    result = error instanceof Error && ["Delivery failed","Missing sender","Missing team origin","Invalid origin"].includes(error.message) ? "delivery" : "error";
  }
  revalidatePath("/team");
  return result;
}
