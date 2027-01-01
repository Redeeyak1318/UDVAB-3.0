import "server-only";
import { cache } from "react";
import type { PublicNotice } from "@/types/announcement";
import { safeLink, type UpdateRow } from "@/lib/updates";
import { publicReader } from "./public-events";

type VisibleRow = Omit<UpdateRow,"publication_status"> & {
  event: {title:string;slug:string;expires_at:string|null} | null;
};

export const publicNotices = cache(async (home=false) => {
  const db = publicReader();
  const items: PublicNotice[] = [];
  const now = Date.now();
  let next = now + 55000;
  const seen = new Set<string>();
  for (let offset=0;;) {
    const {data,error,count} = await db.from("announcements")
      .select("id,title,slug,category,excerpt,content,image_path,image_alt,related_event_id,external_url,is_pinned,is_urgent,published_at,expires_at,updated_at,event:events(title,slug,expires_at)",home ? {} : {count:"exact"})
      .order("is_pinned",{ascending:false}).order("published_at",{ascending:false}).order("id")
      .range(offset,offset+(home?2:499)).overrideTypes<VisibleRow[], {merge:false}>();
    if (error || !data) throw Error("Updates unavailable");
    for (const row of data) {
      if (seen.has(row.id) || !row.published_at || (row.related_event_id && !row.event)) continue;
      seen.add(row.id);
      for (const expiry of [row.expires_at,row.event?.expires_at]) {
        if (expiry && Date.parse(expiry)>now) next=Math.min(next,Date.parse(expiry)+100);
      }
      items.push({
        id:row.id,title:row.title,slug:row.slug,category:row.category,excerpt:row.excerpt,content:row.content,
        imageUrl:row.image_path ? "/api/updates/"+row.id+"/image?v="+encodeURIComponent(row.updated_at) : null,
        imageAlt:row.image_alt,relatedEventId:row.related_event_id,
        externalUrl:row.category==="registrations" ? null : safeLink(row.external_url),
        isPinned:row.is_pinned,isUrgent:row.is_urgent || row.category==="urgent",publishedAt:row.published_at,expiresAt:row.expires_at,
        updatedAt:Date.parse(row.updated_at)>Date.parse(row.published_at)+1000 ? row.updated_at : null,
        event:row.event ? {title:row.event.title,slug:row.event.slug} : null
      });
    }
    if (home) break;
    offset+=data.length;
    if (offset===count) break;
    if (count===null || !data.length || offset>count) throw Error("Updates changed during loading");
  }
  return {items,now,refreshIn:next-now};
});

export function homeNotices() {
  return publicNotices(true).catch(()=>null);
}
