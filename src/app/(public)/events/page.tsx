import { connection } from "next/server";
import { EventCatalogue } from "@/components/events/EventCatalogue";
import { publicCatalogue } from "@/services/public-events";
import { EventRefresh } from "@/components/events/EventRefresh";
import { EventsFailure } from "./EventsFailure";

export const metadata = { title: "All Events | UDVAB 3.0" };

export default async function EventsPage({ searchParams }: PageProps<"/events">) {
  await connection();
  const initial = new URLSearchParams();
  for (const [key, value] of Object.entries(await searchParams)) {
    if (Array.isArray(value)) value.forEach(entry => initial.append(key, entry));
    else if (value !== undefined) initial.set(key, value);
  }
  const result = await publicCatalogue().catch(() => null);
  if (!result) return <EventsFailure />;
  return <>
    <EventRefresh interval={result.refreshIn} snapshot={result.now} />
    <EventCatalogue items={result.events} initialNow={result.now} initialSearch={initial.toString()} />
  </>;
}
