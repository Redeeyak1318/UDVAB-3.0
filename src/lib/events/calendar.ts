import type { ScheduleRow } from "./schedule";

function escapeText(value: string) {
  return value.replace(/[\\;,]/g, "\\$&").replace(/\r\n?|\n/g, "\\n");
}

function utc(ms: number) {
  return new Date(ms).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

// RFC 5545 limits physical lines to 75 octets, including continuation spaces.
function fold(line: string) {
  const encoder = new TextEncoder();
  let bytes = 0;
  let result = "";
  for (const character of line) {
    const length = encoder.encode(character).length;
    if (bytes + length > 75) {
      result += "\r\n ";
      bytes = 1;
    }
    result += character;
    bytes += length;
  }
  return result;
}

export function canDownload({ event, status }: ScheduleRow) {
  return !!event.venue?.trim() && (status === "Upcoming" || status === "Live Now");
}

export function downloadCalendar(row: ScheduleRow) {
  if (!canDownload(row)) return;
  const { event, start, end } = row;
  const id = encodeURIComponent(event.id);
  const url = new URL("/schedule", window.location.origin);
  if (process.env.NODE_ENV === "development" && event.isSample) url.search = "preview=1";
  url.hash = "slot-" + id;
  const data = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//UDVAB//Schedule//EN",
    "BEGIN:VEVENT", "UID:" + id + "@udvab", "DTSTAMP:" + utc(Date.now()),
    "DTSTART:" + utc(start), "DTEND:" + utc(end),
    "SUMMARY:" + escapeText((event.isSample ? "[Sample] " : "") + event.title),
    "LOCATION:" + escapeText(event.venue ?? ""),
    "DESCRIPTION:" + escapeText(event.description || event.shortDescription),
    "URL:" + url.href, "END:VEVENT", "END:VCALENDAR", "",
  ].map(fold).join("\r\n");
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([data], { type: "text/calendar;charset=utf-8" }));
  link.download = event.slug + ".ics";
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
