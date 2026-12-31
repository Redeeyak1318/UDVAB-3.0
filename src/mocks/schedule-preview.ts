import type { FestivalEvent } from "@/types/event";
import { dayKey } from "@/lib/events/schedule";

const minute = 60_000;

export function previewSchedule(records: FestivalEvent[], now: number): FestivalEvent[] {
  const sample = (slug: string) => records.find(item => item.isSample && item.slug === slug);
  const race = sample("robo-race");
  const code = sample("code-sprint");
  const iot = sample("iot-workshop");
  if (!race || !code || !iot) return records;

  const midnight = Date.parse(dayKey(now) + "T00:00:00+05:30");
  const live = Math.max(midnight, Math.floor(now / minute) * minute - 15 * minute);
  const tomorrow = midnight + 1440 * minute;

  function demo(base: FestivalEvent, id: string, title: string, description: string): FestivalEvent {
    return {
      ...base, id: "preview-" + id, slug: "preview-" + id, title,
      description, shortDescription: description, venue: null, participationType: null,
      startDateTime: null, endDateTime: null,
    };
  }

  function timed(base: FestivalEvent, start: number, duration: number, venue: string,
    participationType: FestivalEvent["participationType"],
    scheduleOverride: FestivalEvent["scheduleOverride"] = null): FestivalEvent {
    return {
      ...base, venue, participationType, scheduleOverride,
      startDateTime: new Date(start).toISOString(),
      endDateTime: new Date(start + duration * minute).toISOString(),
    };
  }

  return [
    timed(race, midnight - 540 * minute, 90, "Outdoor Robotics Arena", "Team"),
    timed(code, live, 90, "Computing Lab 1", "Individual"),
    timed(iot, tomorrow + 600 * minute, 120, "Embedded Systems Lab", "Individual"),
    timed(demo(race, "line-follower", "Line Follower", "Tune a robot to navigate a marked track."),
      tomorrow + 600 * minute, 90, "Outdoor Robotics Arena", "Team"),
    timed(demo(iot, "circuit", "Circuit Assembly", "Build and troubleshoot a sensor circuit."),
      midnight + 840 * minute, 60, "Electronics Lab", "Individual", "postponed"),
    timed(demo(code, "debug", "Debug Relay", "Solve programming challenges in pairs."),
      tomorrow + 870 * minute, 75, "Computing Lab 2", "Team", "cancelled"),
    demo(race, "design", "Robot Design Clinic", "Review robot designs with other builders."),
  ];
}
