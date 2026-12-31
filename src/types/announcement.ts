export const categories = {
  announcements: "Announcements",
  registrations: "Registrations",
  schedule: "Schedule Changes",
  results: "Results",
  urgent: "Urgent",
} as const;

export type Announcement = {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  content: string;
  category: keyof typeof categories;
  imageUrl: string | null;
  imageAlt: string | null;
  relatedEventId: string | null;
  externalUrl: string | null;
  isPinned: boolean;
  isUrgent: boolean;
  publicationStatus: "draft" | "scheduled" | "published" | "archived";
  publishedAt: string | null;
  updatedAt: string | null;
  expiresAt: string | null;
};

export type PublicNotice = Omit<Announcement, "publicationStatus" | "publishedAt"> & {
  publishedAt: string;
  sample: boolean;
  event: { title: string } | null;
};
