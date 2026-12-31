import "server-only";
import type { FestivalEvent } from "@/types/event";

export function previewRegistrations(events: FestivalEvent[], now: number): FestivalEvent[] {
  const [race, code, workshop] = ["robo-race", "code-sprint", "iot-workshop"]
    .map(slug => events.find(event => event.isSample && event.slug === slug));
  if (!race || !code || !workshop) return [];
  const at = (hours: number) => new Date(now + hours * 3_600_000).toISOString();
  function demo(base: FestivalEvent, title: string, key: string, fields: Partial<FestivalEvent>): FestivalEvent {
    const slug = "demo-" + key;
    return {
      ...base, id: slug, slug, title, registrationDemo: true, registrationUrl: null,
      shortDescription: "Development example for " + title + ".", description: null,
      registrationRequired: true, registrationOpensAt: at(-48), registrationDeadline: at(72),
      participationType: "Individual", registrationFee: 0, ...fields,
    };
  }
  return [
    demo(code, "Code Sprint", "sprint", { registrationDeadline: at(5.5) }),
    demo(race, "Robo Race", "race", { participationType: "Team", minimumTeamSize: 2,
      maximumTeamSize: 4, registrationFee: 450, feeBasis: "team", registrationDeadline: at(18) }),
    demo(workshop, "IoT Workshop", "iot", { registrationOpensAt: at(2), registrationFee: 150, feeBasis: "participant" }),
    demo(code, "Debug Challenge", "debug", { registrationDeadline: at(-4) }),
    demo(workshop, "Sensor Lab", "sensors", { registrationStatusOverride: "full" }),
    demo(race, "Line Follower", "line", { scheduleOverride: "cancelled", registrationFee: null }),
    demo(workshop, "Circuit Showcase", "circuits", { registrationRequired: false,
      registrationOpensAt: null, registrationDeadline: null, registrationInstructions: "Walk in at the lab entrance." }),
  ];
}
