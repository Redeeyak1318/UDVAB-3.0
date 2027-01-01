import { managedSchedule } from "@/services/managed-schedule";
import { Board } from "./Board";
import "./schedule.css";

export const metadata = { title: "Schedule Management | UDVAB 3.0", robots: { index: false } };

export default async function SchedulePage() {
  const data = await managedSchedule();
  return <Board {...data} />;
}
