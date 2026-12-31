import { feeLabel } from "@/lib/events/registration";
import { displayTime } from "@/lib/events/management";
import type { validateEvent } from "@/lib/events/editor-validation";
import { registrationLabels } from "@/types/event";
import { Poster } from "./Poster";

const labels = new Map<string,string>(Object.entries(registrationLabels));
type PreviewFields = Omit<ReturnType<typeof validateEvent>["values"], "registration_url">;

export function PreviewContent({ event, source, status }: {
  event: PreviewFields; source: string | null; status: string;
}) {
  const team = event.minimum_team_size || event.maximum_team_size;
  const details = [
    ["Starts", displayTime(event.starts_at)], ["Ends", displayTime(event.ends_at)],
    ["Venue", event.venue], ["Schedule", (event.schedule_override || "Automatic") + (event.schedule_changed ? " · Changed" : "")],
    ["Format", event.participation_type],
    ...(team ? [["Team size", (event.minimum_team_size ?? "TBA") + " – " + (event.maximum_team_size ?? "TBA")]] : []),
    ["Eligibility", event.eligibility], ["Coordinator", event.coordinator_name], ["Contact", event.coordinator_contact],
  ];
  const registration = [
    ["Current status", status],
    ["Override", event.registration_status_override ? labels.get(event.registration_status_override) : "Automatic"],
    ["Registration required", event.registration_required == null ? null : event.registration_required ? "Yes" : "No"],
    ["Opens", event.registration_opens_at ? displayTime(event.registration_opens_at) : "Not set"],
    ["Deadline", event.registration_deadline ? displayTime(event.registration_deadline) : "Not set"],
    ["Fee", feeLabel({ registrationFee: event.registration_fee, feeBasis: event.fee_basis === "participant" || event.fee_basis === "team" ? event.fee_basis : null })],
    ["Instructions", event.registration_instructions],
  ];

  return (
    <article className="ops-preview">
      <section className="desk-panel">
        <Poster src={source} alt={event.poster_alt ?? ""} />
        <p className="technical">{event.category}{event.is_featured && " / Featured"}</p>
        <h2>{event.title}</h2>
        <strong>{event.short_description}</strong>
        <p>{event.description}</p>
        {(["rules","prizes"] as const).map(key => event[key]?.length ? <div key={key}>
          <h3>{key === "rules" ? "Rules" : "Prizes"}</h3>
          <ol>{event[key].map((item,index) => <li key={index}>{item}</li>)}</ol>
        </div> : null)}
      </section>
      <div>
        {[details, registration].map((group,index) => <section key={index} className="desk-panel">
          <h2>{index ? "Registration" : "Event information"}</h2>
          <dl>{group.map(([label,value]) => <div key={label}><dt>{label}</dt><dd>{value || "To be announced"}</dd></div>)}</dl>
        </section>)}
      </div>
    </article>
  );
}
