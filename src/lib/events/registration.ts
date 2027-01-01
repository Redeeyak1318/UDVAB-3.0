import { site } from "@/config/site";
import type { FestivalEvent, RegistrationStatus } from "@/types/event";
import { isCompleted } from "./schedule";

export type RegistrationInput = Pick<FestivalEvent, "registrationUrl" | "registrationOpensAt" |
  "registrationDeadline" | "registrationRequired" | "registrationStatusOverride" |
  "registrationDemo" | "scheduleOverride" | "startDateTime" | "endDateTime"> & { formEligible?: boolean };

export function formUrl(value: string | null) {
  if (!value || !/^https:\/\/(forms\.gle|docs\.google\.com)\//i.test(value) ||
      /[\s\\]|%(?![\da-f]{2})|\/(?:\.|%2e){1,2}(?:\/|$)/i.test(value) || !URL.canParse(value)) return null;
  const url = new URL(value);
  const valid = url.hostname === "forms.gle" ? /^\/[\w-]+\/?$/.test(url.pathname)
    : url.hostname === "docs.google.com" && /^\/forms\/(?:u\/\d+\/)?d\/(?:e\/)?[\w-]+\/viewform\/?$/.test(url.pathname);
  return valid ? url.href : null;
}

function instant(value?: string | null) {
  if (!value || !/^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d+)?)?(Z|[+-]\d\d:\d\d)$/i.test(value)) return NaN;
  const date = Date.parse(value.slice(0, 10));
  return Number.isFinite(date) && new Date(date).toISOString().startsWith(value.slice(0, 10))
    ? Date.parse(value) : NaN;
}

export function registrationState(event: RegistrationInput, now: number): RegistrationStatus {
  const manual = event.registrationStatusOverride;
  if (event.scheduleOverride === "cancelled" || manual === "cancelled") return "cancelled";
  if (manual === "closed" || isCompleted(event, now)) return "closed";
  if (manual === "full") return "full";
  if (manual === "not-required" || event.registrationRequired === false) return "not-required";
  const opens = instant(event.registrationOpensAt);
  const closes = instant(event.registrationDeadline);
  if (closes <= now) return "closed";
  if (manual === "tba" || (event.registrationOpensAt != null && !Number.isFinite(opens)) ||
      (event.registrationDeadline != null && !Number.isFinite(closes)) || opens >= closes) return "tba";
  if (opens > now || manual === "coming-soon") return "coming-soon";
  // An anonymous RPC check can authorize manual opening without a deadline.
  if (event.formEligible) return "open";
  const demo = process.env.NODE_ENV === "development" && event.registrationDemo;
  if ((!demo && !formUrl(event.registrationUrl)) || !Number.isFinite(closes)) return "tba";
  return manual === "open" || opens <= now ? "open" : "tba";
}

const dateFormat = new Intl.DateTimeFormat("en-IN", {
  timeZone: site.timeZone, day: "numeric", month: "short", year: "numeric",
  hour: "numeric", minute: "2-digit", hour12: true,
});

export function registrationTime(value?: string | null) {
  const ms = instant(value);
  return Number.isFinite(ms) ? dateFormat.format(ms) + " IST" : null;
}

export function feeLabel(event: Pick<FestivalEvent, "registrationFee" | "feeBasis">) {
  const fee = event.registrationFee;
  if (fee == null || !Number.isFinite(fee) || fee < 0) return "Fee TBA";
  if (fee === 0) return "Free";
  return "₹" + fee.toLocaleString("en-IN", { maximumFractionDigits: 2 }) +
    (event.feeBasis ? " / " + event.feeBasis : "");
}
