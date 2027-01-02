"use client";

import { useState } from "react";
import { Select, TextArea, TextInput } from "@/components/ui";
import { registrationLabels } from "@/types/event";
import { fieldTime, type OrganizerEvent, type Outcome } from "@/lib/events/management";
import { DateTimeInput } from "./DateTimeInput";

type Props = {
  event: OrganizerEvent | null;
  feedback?: Outcome | null;
  locked?:boolean;
  dirty: () => void;
} & ({ participation: true } | { participation?: false; formUrl: string });

export function RegistrationFields(props: Props) {
  const { event, feedback, dirty } = props;
  const [format, setFormat] = useState<string>(event?.participation_type ?? "");
  function error(name: string) {
    const message = feedback?.errors?.[name];
    return message && <small role="alert">{message}</small>;
  }
  function input(name: string, label: string, initial?: string | number | null, type = "text") {
    return <div><TextInput readOnly={name==="registration_url" && props.locked} label={label} name={name} type={type} defaultValue={initial ?? ""}
      aria-invalid={!!feedback?.errors?.[name]} step={type === "number" && name === "registration_fee" ? "0.01" : undefined} />
      {error(name)}</div>;
  }
  function date(name: string, label: string, initial?: string | null) {
    return <DateTimeInput name={name} label={label} initial={fieldTime(initial)}
      error={feedback?.errors?.[name]} onValueChange={dirty} />;
  }
  function area(name: string, label: string, initial?: string | null, rows = 3) {
    return <div className="ops-wide"><TextArea label={label} name={name} rows={rows}
      defaultValue={initial ?? ""} aria-invalid={!!feedback?.errors?.[name]} />{error(name)}</div>;
  }

  if (props.participation) return <>
    <div className="ops-wide"><Select name="participation_type" label="Participation format" value={format} onChange={e => setFormat(e.target.value)}>
      <option value="">To be announced</option><option>Individual</option><option>Team</option><option>Individual or team</option>
    </Select>{error("participation_type")}</div>
    {format && format !== "Individual" && <>
      {input("minimum_team_size","Minimum team size",event?.minimum_team_size,"number")}
      {input("maximum_team_size","Maximum team size",event?.maximum_team_size,"number")}
    </>}
  </>;
  const { formUrl } = props;
  return <>
    <div><Select label="Registration required" name="registration_required"
      defaultValue={event?.registration_required == null ? "" : event.registration_required ? "yes" : "no"}>
      <option value="">Unconfirmed</option><option value="yes">Yes</option><option value="no">No</option>
    </Select>{error("registration_required")}</div>
    <div><Select label="Registration status" name="registration_status_override" defaultValue={event?.registration_status_override ?? ""}>
      <option value="">Automatic</option>
      {Object.entries(registrationLabels).map(([value,label]) => <option key={value} value={value}>{label}</option>)}
    </Select>{error("registration_status_override")}</div>
    <div className="ops-wide">{input("registration_url","Google Forms responder URL",formUrl,"url")}{props.locked && <p className="ops-help">Connected form. Only the Owner can replace this URL through Form mapping.</p>}</div>
    {date("registration_opens_at","Opens · IST",event?.registration_opens_at)}
    {date("registration_deadline","Deadline · IST",event?.registration_deadline)}
    <p className="ops-wide ops-help">Automatic opening requires both times and a valid form. For no deadline, select Registration Open. A future opening still applies.</p>
    {input("registration_fee","Fee in ₹ · 0 for free, blank for TBA",event?.registration_fee,"number")}
    <div><Select name="fee_basis" label="Fee basis" defaultValue={event?.fee_basis ?? ""}>
      <option value="">Unconfirmed</option><option value="participant">Per participant</option><option value="team">Per team</option>
    </Select>{error("fee_basis")}</div>
    {area("registration_instructions","Registration instructions",event?.registration_instructions)}
  </>;
}
