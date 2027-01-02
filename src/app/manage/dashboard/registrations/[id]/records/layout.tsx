import type {ReactNode} from "react";
import "./records.css";

export const metadata={title:"Participant records | UDVAB 3.0"};
export default function RecordsLayout({children}:{children:ReactNode}) {
  return <div className="records">{children}</div>;
}
