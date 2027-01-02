import {registrationTools} from "@/services/registration-tools";
import { syncDirectory } from "@/services/registration-sync";
import { formDirectory } from "@/services/form-mapping";
import { eventDirectory } from "@/services/managed-events";
import { Directory } from "./Directory";
import Link from "next/link";
import { Plus } from "lucide-react";
import { IndustrialStripes } from "@/components/ui";
import { effectivePublications, publicationLabels, root } from "@/lib/events/management";

export const metadata = { title: "Manage events | UDVAB 3.0" };

export default async function EventsPage() {
  const [{ items, serverNow },forms,counts,tools] = await Promise.all([eventDirectory(),formDirectory(),syncDirectory(),registrationTools()]);
  const records=Object.keys(tools).filter(id=>tools[id].records);
  const next = items.reduce<number | null>((earliest, { nextChange }) =>
    nextChange !== null && (earliest === null || nextChange < earliest) ? nextChange : earliest, null);
  return <>
    <div className="desk-heading"><h1>Events <IndustrialStripes /></h1>
      <Link className="button" href={root + "/new"}><Plus size={19} aria-hidden />Create Event</Link>
    </div>
    <dl className="ops-counts">
      <div><dt>Total events</dt><dd>{items.length}</dd></div>
      {effectivePublications.map(key => {
        const count = items.filter(item => item.effective === key).length;
        if (key === "private" && !count) return null;
        return <div key={key}><dt>{publicationLabels[key]}</dt><dd>{count}</dd></div>;
      })}
    </dl>
    <p className="ops-help">Scheduled events count as published from release until expiry. All times are in IST.</p>
    <Directory tools={tools} records={records} counts={counts} forms={forms} items={items} serverNow={serverNow} next={next} />
  </>;
}
