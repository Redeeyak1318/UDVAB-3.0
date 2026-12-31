import "server-only";

export function applicationOrigin() {
  if (process.env.NODE_ENV === "development") return "http://localhost:3000";
  const configured = process.env.APP_URL || process.env.SITE_URL || process.env.NEXT_PUBLIC_SITE_URL;
  if (!configured || !URL.canParse(configured)) return null;
  const url = new URL(configured);
  if (url.protocol !== "https:" || url.username || url.password || url.pathname !== "/" || url.search || url.hash) return null;
  return url.origin;
}
