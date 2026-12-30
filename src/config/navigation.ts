export const navigation = [
  { id: "home", label: "Home" },
  { id: "events", label: "Events" },
  { id: "schedule", label: "Schedule" },
  { id: "updates", label: "Updates" },
] as const;

export const socialLinks: readonly { label: string; href: string }[] = [];
