import Link from "next/link";
import { notFound } from "next/navigation";
import { managedUpdates } from "@/services/managed-updates";
import { privateImage, safeLink, updatesRoot } from "@/lib/updates";
import { displayTime } from "@/lib/events/management";
import { categories } from "@/types/announcement";
import { PublicationRefresh } from "@/components/dashboard/PublicationRefresh";
import { UpdateImage } from "@/components/updates/UpdateImage";
import { Body } from "@/components/updates/Body";

export default async function Preview({params,searchParams}:PageProps<"/manage/dashboard/updates/[id]/preview">) {
  const {item,next,now}=await managedUpdates((await params).id);
  if (!item) notFound();
  const image=privateImage(item), link=item.category==="registrations"?null:safeLink(item.external_url);
  const {saved}=await searchParams;
  return <>
    <PublicationRefresh at={next} serverNow={now}/>
    <header className="ops-bar"><Link href={updatesRoot}>← Updates</Link>
      <Link className="button" href={updatesRoot+"/"+item.id+"/edit"}>Edit update</Link></header>
    {saved && <p className="ops-note" role="status">Update saved. {saved==="review" && "Review the previous image in Storage."}</p>}
    <article className="desk-panel">
      <p className="technical">Private preview / {categories[item.category]} / {item.status} {item.is_pinned && "· Pinned"} {item.is_urgent && "· Urgent"}</p>
      {item.automatic && <p className="ops-note">Automatic draft. {item.stale && "Schedule changed again. Check current details."}</p>}
      <h1>{item.title}</h1><p>{item.excerpt}</p>
      {item.published_at && <p>Release · {displayTime(item.published_at)}</p>}
      {item.expires_at && <p>Expiry · {displayTime(item.expires_at)}</p>}
      {image && <UpdateImage src={image} alt={item.image_alt ?? ""} eager />}
      <Body text={item.content}/>
      <p>{item.event?.title} {item.activity?.title} {item.blocked && "· Hidden by linked publication"}</p>
      {link && <a href={link} target="_blank" rel="noopener noreferrer">Additional information ↗</a>}
    </article>
  </>;
}
