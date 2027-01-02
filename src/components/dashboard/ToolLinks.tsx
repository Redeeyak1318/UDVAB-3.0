import Link from "next/link";
import {registrations} from "./navigation";
import type {Tools} from "@/services/registration-tools";

export function ToolLinks({id,access}:{id:string;access?:Tools}){
  const path=registrations+"/"+id;
  return <>
    {access?.retention&&<Link prefetch={false} href={path+"/retention"}>Registration privacy</Link>}
    {access?.attendance&&<Link prefetch={false} href={path+"/attendance"}>Attendance</Link>}
    {access?.notify&&<Link prefetch={false} href={path+"/notifications"}>Notifications</Link>}
    {access?.download&&<Link prefetch={false} href={path+"/exports"}>Exports</Link>}
  </>;
}
