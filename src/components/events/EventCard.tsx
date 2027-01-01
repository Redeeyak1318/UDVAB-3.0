import { feeLabel } from "@/lib/events/registration";
import { PublicPoster } from "./PublicPoster";
import Image from "next/image";
import { Bookmark, CalendarDays, Clock, MapPin, Users } from "lucide-react";
import { EventDetailsTrigger } from "./EventDetails";
import { Divider, IndustrialStripes } from "@/components/ui";
import type { PublicEvent } from "@/types/event";
import { RegistrationBadges } from "./RegistrationBadges";
import type { EventStatus } from "@/lib/events/status";

type CardActions = {
  status: EventStatus;
  saved: boolean;
  toggle: (id: string) => void;
};

type CardProps = { event: PublicEvent } & (
  | { discovery: CardActions & { list: boolean } }
  | { featured: CardActions }
);

function EventInformation({ event }: { event: PublicEvent }) {
  const { date, time, venue, participationType, minimumTeamSize: min, maximumTeamSize: max } = event;
  const size = min && max ? (min === max ? String(min) : `${min}–${max}`)
    : min ? `at least ${min}` : max ? `up to ${max}` : "";
  const schedule = [date, time && time + " IST"].filter(Boolean).join(" · ");

  return (
    <ul className="event-info">
      {!schedule && !venue ? (
        <li><CalendarDays aria-hidden />Schedule and venue will be announced soon.</li>
      ) : (
        <>
          <li><CalendarDays aria-hidden />{schedule || "Schedule pending"}
            {date && !time && " · Time pending"}{time && !date && " · Date pending"}</li>
          <li><MapPin aria-hidden />{venue || "Venue pending"}</li>
        </>
      )}
      {participationType && <li><Users aria-hidden />{participationType}
        {participationType !== "Individual" && size && ` · ${size} per team`}</li>}
    </ul>
  );
}

export function EventCard(props: CardProps) {
  const { event } = props;
  const actions = "featured" in props ? props.featured : props.discovery;
  const discovery = "discovery" in props ? props.discovery : undefined;
  const status = discovery?.status;
  const Heading = discovery ? "h2" : "h3";
  return (
    <article id={event.id} className={discovery ? "event" : "event flex min-w-0 flex-col"}>
      <button type="button" className="save-event" aria-pressed={actions.saved}
        aria-label={`Save ${event.title}`} onClick={() => actions.toggle(event.id)}>
        <Bookmark aria-hidden size={20} fill={actions.saved ? "currentColor" : "none"} />
      </button>
      {status && <span className="poster-status technical"
        data-state={status.completed ? "completed" : status.registrationStatus}>{event.managed && status.registrationStatus === "not-required" ? "Registration not required" : status.label}</span>}
      <div className="event-art">
        {event.managed ? <PublicPoster event={event} /> : event.posterUrl ? (
          <Image
            src={event.posterUrl}
            alt=""
            fill
            sizes={discovery?.list
              ? "(min-width: 768px) clamp(240px, 24vw, 336px), 33vw"
              : "(min-width: 1840px) 560px, (min-width: 1024px) calc(31.34vw - 16px), (min-width: 768px) calc(47vw - 12px), 94vw"}
          />
        ) : (
          <div className="grid h-full place-items-center text-5xl"><IndustrialStripes /></div>
        )}
      </div>
      <div className="event-body flex flex-1 flex-col wrap-anywhere">
        <p className="technical event-category">
          {event.category}{discovery && event.isFeatured && " / Featured"}{event.isSample && <> <span>/</span> Sample event</>}
        </p>
        <Heading>{event.title}</Heading>
        {status ? (
          <>
            <p className="event-excerpt">{event.shortDescription}</p>
            <EventInformation event={event} />
            {event.registrationFee != null && <p className="technical">{feeLabel(event)}</p>}
            {status.closing && <p className="closing"><Clock size={16} aria-hidden />{status.closing}</p>}
          </>
        ) : (
          <>
            <ul className="mb-auto grid gap-2 [&_svg]:shrink-0">
              <li><CalendarDays aria-hidden />{event.date ?? "Date to be confirmed"}</li>
              <li><Clock aria-hidden />{event.time ? `${event.time} IST` : "Time to be confirmed"}</li>
              <li><MapPin aria-hidden />{event.venue ?? "Venue to be confirmed"}</li>
              <li><Users aria-hidden />{event.participationType ?? "Format to be confirmed"}</li>
            </ul>
            <RegistrationBadges status={actions.status} />
          </>
        )}
        <Divider />
        <EventDetailsTrigger event={event} />
      </div>
    </article>
  );
}
