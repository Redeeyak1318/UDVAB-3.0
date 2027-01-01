export const registrationLabels = {
  "coming-soon": "Opening Soon",
  open: "Registration Open",
  closed: "Registration Closed",
  full: "Seats Full",
  cancelled: "Cancelled",
  "not-required": "Registration not required",
  tba: "Registration TBA",
} as const;

export type RegistrationStatus = keyof typeof registrationLabels;

export type FestivalEvent = {
  id: string;
  slug: string;
  title: string;
  category: string;
  shortDescription: string;
  description: string | null;
  posterUrl: string | null;
  // ISO 8601 instants with an explicit offset.
  startDateTime: string | null;
  endDateTime: string | null;
  scheduleOverride?: "cancelled" | "postponed" | null;
  scheduleChanged?: boolean;
  venue: string | null;
  participationType: "Individual" | "Team" | "Individual or team" | null;
  minimumTeamSize: number | null;
  maximumTeamSize: number | null;
  eligibility: string | null;
  rules: string[] | null;
  prizes: string[] | null;
  registrationStatusOverride?: RegistrationStatus | null;
  registrationRequired?: boolean | null;
  registrationOpensAt?: string | null;
  registrationFee?: number | null;
  feeBasis?: "participant" | "team" | null;
  registrationInstructions?: string | null;
  registrationDemo?: boolean;
  registrationUrl: string | null;
  registrationDeadline: string | null;
  coordinatorName: string | null;
  coordinatorContact: string | null;
  isFeatured: boolean;
  isSample: boolean;
  publicationStatus: "draft" | "scheduled" | "published" | "archived";
  createdAt: string | null;
  updatedAt: string | null;
};

export type PublicEvent = Pick<FestivalEvent,
  "id" | "slug" | "title" | "category" | "shortDescription" | "description" |
  "posterUrl" | "venue" | "participationType" | "isSample" | "registrationStatusOverride" |
  "registrationRequired" | "registrationOpensAt" | "registrationFee" | "feeBasis" |
  "registrationInstructions" | "registrationDemo" |
  "startDateTime" | "endDateTime" | "registrationDeadline" | "minimumTeamSize" | "maximumTeamSize" |
  "eligibility" | "rules" | "prizes" | "coordinatorName" | "coordinatorContact" | "registrationUrl" |
  "scheduleOverride" | "scheduleChanged"
> & {
  serverNow: number;
  managed?: boolean;
  expiresAt?: string | null;
  formEligible?: boolean;
  posterAlt?: string | null;
  isFeatured?: boolean;
  registrationStatus: RegistrationStatus;
  date: string | null;
  time: string | null;
  completed: boolean;
};
