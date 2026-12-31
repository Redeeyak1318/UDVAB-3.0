import "server-only";
import type { Announcement } from "@/types/announcement";

function sample(slug: string, category: Announcement["category"], title: string,
  excerpt: string, body: string, hour: number, relatedEventId: string | null = null,
  imageAlt: string | null = null): Announcement {
  return {
    id: slug, slug, title, excerpt, category, relatedEventId,
    content: excerpt + "\n\n" + body,
    imageUrl: imageAlt && relatedEventId ? "/images/events/" + relatedEventId + ".webp" : null,
    imageAlt, externalUrl: null, isPinned: category === "urgent", isUrgent: category === "urgent",
    publicationStatus: "published", publishedAt: "2025-03-10T" + hour + ":00:00+05:30",
    updatedAt: category === "urgent" ? "2025-03-10T18:15:00+05:30" : null, expiresAt: null,
  };
}

export const samples = [
  sample("sample-track-change", "urgent", "Robo Race moves to the indoor track",
    "In this drill, teams switch to the indoor circuit. The starting order stays the same.",
    "Bring your robot to the inspection desk before entering the track. Leave the outer lane clear for teams completing their run.",
    18, "robo-race", "Robo Race event poster"),
  sample("sample-registration", "registrations", "Code Sprint registration opens",
    "This example shows how the opening of a registration window will be announced.",
    "When registration is available, use the approved form on the event listing. This sample does not accept entries.", 17, "code-sprint"),
  sample("sample-workshop", "schedule", "Workshop moves to the afternoon",
    "The demonstration timetable moves the hands-on session after lunch.",
    "The introductory talk stays in the morning. Bring the same development board to both sessions.", 16,
    "iot-workshop", "IoT Workshop event poster"),
  sample("sample-results", "results", "Code Sprint final standings",
    "Sample teams Byte and Loop take the first two places.",
    "First place · Team Byte\nSecond place · Team Loop\n\nThese fictional standings illustrate a results notice.", 15, "code-sprint"),
  sample("sample-guide", "announcements", "Plan your festival day",
    "Bookmark sessions and review your personal lineup in the schedule.",
    "Choose Saved Events to see your selections. Bookmarks stay in this browser and do not register you for an event.", 14),
  sample("sample-practice", "schedule", "Practice runs start earlier",
    "The sample track plan adds time for calibration before qualifying.",
    "Teams can check steering and sensors during practice. Qualifying runs follow in the original order.", 13, "robo-race"),
  sample("sample-equipment", "announcements", "What to bring to the electronics lab",
    "A laptop and a compatible data cable are useful for this sample exercise.",
    "Check that your cable supports data transfer. Label equipment before sharing a workbench.", 12, "iot-workshop"),
];
