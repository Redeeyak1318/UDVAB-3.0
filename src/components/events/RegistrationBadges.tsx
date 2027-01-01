import { Badge } from "@/components/ui";
import type { EventStatus } from "@/lib/events/status";
import { registrationLabels } from "@/types/event";

export function RegistrationBadges({ status }: { status: EventStatus }) {
  const { registrationStatus, completed, closing } = status;
  return <div className="event-status flex flex-wrap gap-2" data-registration={registrationStatus}>
    <Badge>{registrationStatus === "not-required" ? "Registration not required" : registrationLabels[registrationStatus]}</Badge>
    {completed && <Badge>Completed</Badge>}
    {closing && <span className="technical self-center">{closing}</span>}
  </div>;
}
