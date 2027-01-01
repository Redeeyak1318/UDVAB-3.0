import Link from "next/link";
import { Pencil } from "lucide-react";
import { IndustrialStripes } from "@/components/ui";
import { PreviewContent } from "../../PreviewContent";
import { eventId, displayTime, posterSource, root } from "@/lib/events/management";
import { registrationLabels } from "@/types/event";
import { previewEvent } from "@/services/managed-events";
import { PublicationRefresh } from "@/components/dashboard/PublicationRefresh";

export const metadata = { title: "Private event preview | UDVAB 3.0" };

export default async function Preview({ params, searchParams }: PageProps<"/manage/dashboard/events/[id]/preview">) {
  const event = await previewEvent((await params).id);
  const { saved, draft } = await searchParams;
  return <>
    <PublicationRefresh at={event.nextChange} serverNow={event.serverNow} />
    <div className="desk-heading">
      <h1>Private preview <IndustrialStripes /></h1>
      <Link className="button" href={root + "/" + event.id + "/edit"}><Pencil size={17} />Edit event</Link>
    </div>
    {(saved === "yes" || saved === "review") && <p className="ops-note" role="status">
      Event saved. {saved === "review" && "The previous poster was retained. Check references in Storage before manual cleanup."}
    </p>}
    {typeof draft==="string" && eventId.test(draft) && <p className="ops-note" role="status">
      Schedule updated. An announcement draft is ready for review. <Link href={"/manage/dashboard/updates/"+draft+"/edit"}>Review Draft →</Link>
    </p>}
    <div className="ops-bar"><Link href={root}>← All events</Link>
      <strong className="technical">{event.effective} / {event.visibility}</strong>
    </div>
    <p className="ops-help">Release: {event.published_at ? displayTime(event.published_at) : "Not set"} · Expiry: {event.expires_at ? displayTime(event.expires_at) : "Not set"}</p>
    <PreviewContent event={event} source={posterSource(event)} status={registrationLabels[event.registration]} />
  </>;
}
