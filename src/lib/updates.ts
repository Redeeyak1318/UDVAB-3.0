import type { Announcement } from "@/types/announcement";
import type { Publication } from "./events/management";

export const updatesRoot = "/manage/dashboard/updates";
export type SourceRow = {
  id: string; title: string; publication_status: Publication;
  published_at: string | null; expires_at: string | null;
};
export type UpdateRow = SourceRow & {
  slug: string; category: Announcement["category"]; excerpt: string; content: string;
  image_path: string | null; image_alt: string | null; related_event_id: string | null;
  external_url: string | null; is_pinned: boolean; is_urgent: boolean; updated_at: string;
};
export function safeLink(value: string | null) {
  if (!value || !/^https:\/\/[a-zA-Z0-9.-]+(?:\/[^\s\\]*)?$/.test(value) ||
      Array.from(value).some(char => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127) || !URL.canParse(value)) return null;
  const url = new URL(value);
  return url.hostname && !url.username && !url.password ? url.href : null;
}
export function privateImage(item?: UpdateRow) {
  return item?.image_path ? updatesRoot + "/" + item.id + "/image?v=" + encodeURIComponent(item.updated_at) : null;
}
