import {notices} from "@/services/registration-notifications";
import {site} from "@/config/site";
import {invitationLocation} from "@/lib/email/invitation";
import {kinds,registrationMessage} from "@/lib/registration-notifications";
import {Unavailable} from "../records/Unavailable";
import {Inbox} from "./Inbox";
import "../records/records.css";
import "../tools.css";

export const metadata={title:"Registration notifications | UDVAB 3.0"};
export default async function Notifications({params}:PageProps<"/manage/dashboard/registrations/[id]/notifications">){
  const {id}=await params;
  const data=await notices(id,1,"","");
  if(typeof data==="string") return <Unavailable status={data}/>;
  const origin=invitationLocation()?.link??"https://example.invalid";
  return <div className="records reg-tools"><Inbox key={id} id={id} initial={data}/>
    <details className="desk-panel"><summary>Template previews · synthetic data</summary>
      {Object.entries(kinds).map(([kind,label])=>{
        const allocated=["promoted","allocated"].includes(kind);
        const message=registrationMessage({title:"Robo Race Lab · Demo",reference:"DEMO-001",kinds:[kind],
          approval:kind==="registration_rejected"?"rejected":allocated||["approved","waitlisted"].includes(kind)?"approved":"pending",
          allocation:allocated?"allocated":kind==="waitlisted"?"waitlisted":"pending",
          withdrawal:["withdrawal_accepted","administrative_withdrawal"].includes(kind)?"withdrawn":"none"},origin,site.organizer);
        return <details key={kind}><summary>{label}</summary><p>{message.subject}</p>
          <iframe sandbox="" loading="lazy" title={label} srcDoc={message.html}/>
          <details><summary>Plain text</summary><pre>{message.text}</pre></details></details>;
      })}
    </details></div>;
}
