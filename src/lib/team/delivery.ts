import "server-only";
import {emailOtpConfigured} from "@/lib/auth/email-otp";
import type {AuthSession} from "@/lib/auth/store";
import type {Locale} from "@/lib/i18n/config";
import {labels} from "./labels";

// Never build an invitation link from an untrusted Host header.
function inviteOrigin() {
  const configured = process.env.TEAM_APP_ORIGIN ||
    (process.env.GOOGLE_AUTH_REDIRECT_URI && new URL(process.env.GOOGLE_AUTH_REDIRECT_URI).origin) ||
    (process.env.VERCEL_URL && "https://" + process.env.VERCEL_URL);
  if (!configured) throw Error("Missing team origin");
  const url = new URL(configured);
  if (url.protocol !== "https:" || url.username || url.password || url.href !== url.origin + "/") throw Error("Invalid origin");
  return url.origin;
}

export function delivery(session:AuthSession,email:string,locale:Locale) {
  if (!emailOtpConfigured()) throw Error("Missing sender");
  const origin = inviteOrigin();
  const d = labels[locale];
  const owner = session.displayName || session.email;
  return async (token:string,expiresAt:Date,shopName:string|null,workspace=session.workspaceName) => {
    const title = (owner+" "+d.subject+" "+(shopName || workspace)).replace(/[\r\n]/g," ").slice(0,180);
    const link = origin + "/invitation#" + token;
    const response = await fetch("https://api.resend.com/emails",{
      method:"POST", headers:{Authorization:"Bearer "+process.env.RESEND_API_KEY,"Content-Type":"application/json"},
      body:JSON.stringify({
        from:"JavinSenseStudios <no-reply@" + process.env.RESEND_EMAIL_DOMAIN!.trim() + ">",
        to:[email], subject:title,
        text:[title,workspace,d.instruction,d.ignore,d.reviewInvite+"\n"+link,d.expires+" "+expiresAt.toUTCString()].join("\n\n"),
      }),
      signal:AbortSignal.timeout(12000), cache:"no-store",
    });
    if(!response.ok) throw Error("Delivery failed");
  };
}
