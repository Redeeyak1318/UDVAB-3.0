import "server-only";
import {deliverOnce,safeHeader,type Delivery} from "@/lib/registration-notifications";
import { randomUUID } from "node:crypto";
import { invitationLocation, invitationMessage } from "./invitation";

export function googleAddress(value: unknown) {
  if (typeof value !== "string" || value.length > 254 ||
      Array.from(value).some(char => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127)) return null;
  const email = value.trim().toLowerCase();
  const [local, domain, ...extra] = email.split("@");
  if (!local || !domain || extra.length || email.length > 254 || local.length > 64 ||
      !/^[a-z0-9!#$%&'*+/=?^_{}|~-]+(?:\.[a-z0-9!#$%&'*+/=?^_{}|~-]+)*$/.test(local) ||
      !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(domain)) return null;
  return email;
}

function mime(from: string, to: string, {subject,text,html}:ReturnType<typeof invitationMessage>) {
  if(!safeHeader(subject)) throw Error("Invalid subject");
  const boundary = "udvab_" + randomUUID();
  const part = (type: string, body: string) => [
    "--" + boundary, "Content-Type: text/" + type + "; charset=UTF-8",
    "Content-Transfer-Encoding: base64", "",
    Buffer.from(body, "utf8").toString("base64").match(/.{1,76}/g)?.join("\r\n"),
  ];
  const message = [
    "From: UDVAB 3.0 <" + from + ">", "To: <" + to + ">", "Subject: " + subject,
    "Date: " + new Date().toUTCString(), "MIME-Version: 1.0",
    'Content-Type: multipart/alternative; boundary="' + boundary + '"', "",
    ...part("plain", text), ...part("html", html), "--" + boundary + "--", "",
  ].join("\r\n");
  return Buffer.from(message, "utf8").toString("base64url");
}

const scope = "https://www.googleapis.com/auth/gmail.send";
const options = { method: "POST", redirect: "error", cache: "no-store" } as const;

// Only called after the database has reserved this invitation's send attempt.
type MailResult = "configuration" | "expired" | "authorization" | "inactive" | "accepted" | "failed" | "unknown";

export async function sendInvitation(recipient: string, expiresAt: string): Promise<MailResult> {
  const to = googleAddress(recipient);
  const from = googleAddress(process.env.GMAIL_SENDER_EMAIL);
  const location=invitationLocation();
  if(!to||!from||!location) return "configuration";
  const auth=await authorizeMailbox();
  if(typeof auth==="string") return auth==="temporary"?"unknown":auth;
  try {
    if (!(Date.parse(expiresAt) > Date.now())) return "inactive";
    const sent = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
      ...options, signal: AbortSignal.timeout(10000),
      headers: { Authorization: "Bearer " + auth.access, "Content-Type": "application/json" },
      body: JSON.stringify({ raw: mime(from, to, invitationMessage(location.link,expiresAt)) }),
    });
    if (sent.status === 401 || sent.status === 403) return "authorization";
    return sent.ok ? "accepted" : "failed";
  } catch {
    return "unknown";
  }
}

async function authorizeMailbox():Promise<{access:string}|"configuration"|"authorization"|"expired"|"temporary">{
  const client = process.env.GMAIL_CLIENT_ID;
  const secret = process.env.GMAIL_CLIENT_SECRET;
  const refresh = process.env.GMAIL_REFRESH_TOKEN;
  if (!client || !secret || !refresh) return "configuration";
  try {
    const exchange = await fetch("https://oauth2.googleapis.com/token", {
      ...options, signal: AbortSignal.timeout(8000),
      body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: refresh,
        client_id: client, client_secret: secret, scope }),
    });
    if(exchange.status===429||exchange.status>=500) return "temporary";
    const token: unknown = await exchange.json();
    if (!exchange.ok) {
      return token && typeof token === "object" && "error" in token && token.error === "invalid_grant"
        ? "expired" : "authorization";
    }
    if (!token || typeof token !== "object" || !("access_token" in token) ||
        typeof token.access_token !== "string" || !token.access_token ||
        ("scope" in token && token.scope !== scope)) return "authorization";
    return {access:token.access_token};
  } catch {return "temporary";}
}

// Resolve the recipient only after OAuth succeeds, immediately before the provider call.
export async function sendNotice(resolve:()=>Promise<{address:string;message:ReturnType<typeof invitationMessage>}|null>):Promise<Delivery|"superseded">{
  const from=googleAddress(process.env.GMAIL_SENDER_EMAIL);
  if(!from) return "configuration";
  const auth=await authorizeMailbox();
  if(typeof auth==="string") return auth==="expired"?"authorization":auth;
  const job=await resolve();
  if(!job) return "superseded";
  const to=googleAddress(job.address);
  if(!to) return "permanent";
  const raw=mime(from,to,job.message);
  return deliverOnce(()=>fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send",{
    ...options,signal:AbortSignal.timeout(10000),headers:{Authorization:"Bearer "+auth.access,"Content-Type":"application/json"},
    body:JSON.stringify({raw})
  }));
}
