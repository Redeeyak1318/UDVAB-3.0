import { site } from "@/config/site";
import { isCompleted } from "./schedule";
import { registrationLabels } from "@/types/event";
import { registrationState, type RegistrationInput } from "./registration";

const calendar = new Intl.DateTimeFormat("en-GB", {
  timeZone: site.timeZone, day: "2-digit", month: "2-digit", year: "numeric",
});

function calendarDay(instant: number) {
  const [day, month, year] = calendar.format(instant).split("/").map(Number);
  return Date.UTC(year, month - 1, day) / 86_400_000;
}

export function eventStatus(event: RegistrationInput, now: number) {
  const deadline = Date.parse(event.registrationDeadline ?? "");
  const completed = isCompleted(event, now);
  const registrationStatus = registrationState(event, now);
  let closing: string | null = null;
  if (registrationStatus === "open" && Number.isFinite(deadline)) {
    const days = calendarDay(deadline) - calendarDay(now);
    closing = days === 0 ? "Closes today" : days === 1 ? "Closes tomorrow" : `Closes in ${days} days`;
  }
  return {
    registrationStatus, completed, closing,
    label: completed ? "Event Completed" : registrationLabels[registrationStatus],
  };
}

export type EventStatus = ReturnType<typeof eventStatus>;
