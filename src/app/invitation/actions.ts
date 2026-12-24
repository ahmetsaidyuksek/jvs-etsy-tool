"use server";

import {cookies} from "next/headers";
import {redirect} from "next/navigation";
import {requestIp,requireAccountSession,sessionCookieOptions} from "@/lib/auth";
import {allowAuthAttempt} from "@/lib/auth/store";
import {answerInvitation,inviteCookie,lifetime} from "@/lib/team/invite";

export async function rememberInvitation(token:string) {
  if(typeof token !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(token) || !await allowAuthAttempt(await requestIp())) return false;
  (await cookies()).set(inviteCookie,token,{...sessionCookieOptions(),maxAge:lifetime});
  return true;
}

export async function respond(form:FormData) {
  const store = await cookies();
  const session = await requireAccountSession();
  const response = form.get("decision");
  if (!session.emailVerified || !session.mfaVerifiedAt || !await allowAuthAttempt(await requestIp()) ||
      (response !== "accepted" && response !== "declined")) redirect("/invitation?error=1");
  const ok = await answerInvitation(store.get(inviteCookie)?.value,String(form.get("id")),session,response).catch(()=>false);
  if (!ok) redirect("/invitation?error=1");
  store.delete(inviteCookie);
  redirect(response === "accepted" ? "/assigned" : "/workspace");
}
