import "server-only";
import { site } from "@/config/site";

export function invitationLocation() {
  const raw = process.env.APP_URL;
  if (!raw || !URL.canParse(raw)) return null;
  const url = new URL(raw);
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (url.username || url.password || url.pathname !== "/" || url.search || url.hash ||
      (url.protocol !== "https:" && !(local && url.protocol === "http:"))) return null;
  return { link: new URL("/manage/invitation", url.origin).href, local };
}

export function invitationTime(instant: string) {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: site.timeZone, dateStyle: "long", timeStyle: "short",
  }).format(new Date(instant)) + " IST";
}

function escapeHtml(value: string) {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}

export function invitationMessage(link: string, expiresAt: string) {
  const subject = "You've been invited to manage UDVAB 3.0";
  const heading = "You've been invited";
  const intro = "You have been invited to join the UDVAB 3.0 management team as an Administrator.";
  const instruction = "Sign in using your invited Google account to review and accept this invitation.";
  const expiry = "Invitation expires " + invitationTime(expiresAt) + ".";
  const ignore = "If you weren’t expecting this invitation, you can ignore this email.";
  const text = ["UDVAB 3.0", heading, intro, instruction, "Review Invitation: " + link,
    expiry, ignore, site.organizer].join("\r\n\r\n");
  const url = escapeHtml(link);
  const html = `<!doctype html><html lang="en"><body style="margin:0;background:#f2f0eb;color:#101010">
    <div style="max-width:580px;margin:0 auto;background:#faf9f6;font:16px/1.55 Arial,Helvetica,sans-serif">
      <div style="background:#101010;padding:24px;color:white;border-bottom:5px solid #ff5000;font:bold 30px Impact,Arial,sans-serif">
        UDVAB <span style="color:#ff5000">3.0 ///</span></div>
      <div style="padding:24px">
        <h1 style="margin:0;font: bold 28px/1.2 Arial,sans-serif">${escapeHtml(heading)}</h1>
        <p>${escapeHtml(intro)}</p><p>${escapeHtml(instruction)}</p>
        <a href="${url}" style="display:inline-block;background:#ff5000;color:#101010;text-decoration:none;padding:14px 20px;font-weight:bold">Review Invitation &#8599;</a>
        <p style="font:14px/1.5 monospace">${escapeHtml(expiry)}</p>
        <p style="font-size:14px;word-break:break-all">Or copy this link<br><a style="color:#943000" href="${url}">${url}</a></p>
        <p style="color:#525252;font-size:14px">${escapeHtml(ignore)}</p>
      </div><div style="padding:18px 24px;border-top:1px solid #b8b5af;font:13px monospace">${escapeHtml(site.organizer)}</div>
    </div></body></html>`;
  return { subject, text, html };
}
