import type { FestivalEvent } from "@/types/event";

const pending = {
  startDateTime: null, endDateTime: null, venue: null,
  participationType: null, minimumTeamSize: null, maximumTeamSize: null,
  eligibility: null, rules: null, prizes: null,
  coordinatorName: null, coordinatorContact: null,
  registrationStatusOverride: null, registrationUrl: null, registrationDeadline: null,
  publicationStatus: "published", isSample: true, isFeatured: true,
  createdAt: null, updatedAt: null,
} as const;

export const eventRecords: readonly FestivalEvent[] = [
  {
    ...pending,
    id: "robo-race",
    slug: "robo-race",
    title: "Robo Race",
    category: "Robotics",
    posterUrl: "/images/events/robo-race.webp",
    shortDescription: "Build a robot and guide it through a timed obstacle course.",
    description: "Build a robot and guide it through a timed obstacle course. Balance speed with precision on each turn.",
  },
  {
    ...pending,
    id: "code-sprint",
    slug: "code-sprint",
    title: "Code Sprint",
    category: "Programming",
    posterUrl: "/images/events/code-sprint.webp",
    shortDescription: "Solve a series of programming challenges against the clock.",
    description: "Solve a series of programming challenges against the clock. Test your solutions against tricky inputs.",
  },
  {
    ...pending,
    id: "iot-workshop",
    slug: "iot-workshop",
    title: "IoT Workshop",
    category: "Electronics",
    posterUrl: "/images/events/iot-workshop.webp",
    shortDescription: "Connect a sensor to a microcontroller and learn how to send its readings to a connected device.",
    description: "Connect a sensor to a microcontroller and learn how to send its readings to a connected device.",
  },
];
