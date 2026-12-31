export const navigation = [
  { id: "home", label: "Home" },
  { id: "events", label: "Events" },
  { id: "schedule", label: "Schedule" },
  { id: "updates", label: "Updates" },
] as const;

export const socialLinks: readonly { label: string; href: string }[] = [];

export type PublicPage = "home" | "events" | "schedule" | "updates" | "register";

export function publicHref(id: string, page: PublicPage) {
  if (id === "events") return "/events";
  if (id === "schedule") return "/schedule";
  if (id === "updates") return "/updates";
  if (id === "register") return "/register";
  return page !== "home" ? "/#" + id : "#" + id;
}
