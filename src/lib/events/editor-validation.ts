import { registrationLabels } from "@/types/event";
import { formUrl } from "./registration";
import { fieldTime, posterLimit, posterTypes, publications, type OrganizerEvent } from "./management";

function readers(form: FormData, current: OrganizerEvent | null, errors: Record<string,string>) {
  function text(key: string, limit = 200) {
    const raw = form.get(key);
    if (raw === null) return "";
    if (typeof raw !== "string" || raw.includes("\0") || raw.length > limit) {
      errors[key] = "Enter up to " + limit + " characters.";
      return "";
    }
    return raw.trim();
  }
  function option(key: string, choices: readonly string[]) {
    const input = text(key);
    if (input && !choices.includes(input)) errors[key] = "Choose a listed option.";
    return input || null;
  }
  function date(key: "starts_at" | "ends_at" | "registration_opens_at" | "registration_deadline" | "published_at" | "expires_at") {
    const input = text(key);
    if (!input) return null;
    const parsed = Date.parse(input + "+05:30");
    if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d)?$/.test(input) ||
        !Number.isFinite(parsed) || !fieldTime(new Date(parsed).toISOString()).startsWith(input)) {
      errors[key] = "Enter a valid date and time in IST.";
      return null;
    }
    // Only untouched controls submit seconds. Preserve database precision and offset.
    const saved = current?.[key];
    if (saved && input === fieldTime(saved)) return saved;
    return new Date(parsed).toISOString();
  }
  function number(key: string, money = false) {
    const input = text(key);
    if (!input) return null;
    if (!(money ? /^\d{1,10}(\.\d{1,2})?$/ : /^[1-9]\d{0,8}$/).test(input)) {
      errors[key] = money ? "Enter a non-negative amount with up to two decimals." : "Enter a positive whole number.";
      return null;
    }
    return Number(input);
  }
  return {text,option,date,number};
}

export function registrationValues(form: FormData, current: OrganizerEvent | null, releasing: boolean, errors: Record<string,string>) {
  const {text,option,date,number} = readers(form,current,errors);
  const participation = option("participation_type", ["Individual", "Team", "Individual or team"]);
  const team = participation === "Team" || participation === "Individual or team";
  const min = team ? number("minimum_team_size") : null;
  const max = team ? number("maximum_team_size") : null;
  if (min && max && min > max) errors.maximum_team_size = "Maximum must be at least the minimum.";
  const required = option("registration_required", ["yes", "no"]);
  const manual = option("registration_status_override", Object.keys(registrationLabels));
  const opens = date("registration_opens_at"), closes = date("registration_deadline");
  const raw = text("registration_url", 2048);
  const url = formUrl(raw);
  if (raw && !url) errors.registration_url = "Use a Google Forms HTTPS responder link, not an editor link.";
  if (opens && closes && Date.parse(opens) >= Date.parse(closes)) errors.registration_deadline = "Deadline must follow opening.";
  if (manual === "open" && required === "no") errors.registration_required = "Enable registration before selecting Registration Open.";
  if (manual === "open" && !url) errors.registration_url = "An open registration needs a valid Google Form.";
  if (releasing && required !== "no" && !manual && opens && closes && !url) {
    errors.registration_url = "Add a valid form for automatic opening or select a non-open override.";
  }
  const fee = number("registration_fee", true);
  const basis = option("fee_basis", ["participant", "team"]);
  if (releasing && fee && !basis) errors.fee_basis = "Specify how this fee is charged.";

  return {
    participation_type: participation, minimum_team_size: min, maximum_team_size: max,
    registration_required: required ? required === "yes" : null,
    registration_url: url, registration_opens_at: opens, registration_deadline: closes,
    registration_fee: fee, fee_basis: basis, registration_status_override: manual,
    registration_instructions: text("registration_instructions", 3000) || null,
  };
}

export function validateEvent(form: FormData, current: OrganizerEvent | null, now: number) {
  const errors: Record<string, string> = {};
  const {text, option, date} = readers(form,current,errors);
  function entries(key: string) {
    const values = form.getAll(key);
    const rows: string[] = [];
    for (const item of values) {
      if (typeof item !== "string" || item.length > 1000 || item.includes("\0") || values.length > 50) {
        errors[key] = "Use up to 50 entries of at most 1,000 characters each.";
        break;
      }
      if (item.trim()) rows.push(item.trim());
    }
    return rows.length ? rows : null;
  }
  const status = option("publication_status", publications);
  if (!status) errors.publication_status = "Select a publication action.";
  const releasing = status === "published" || status === "scheduled";
  const title = text("title", 180);
  const category = text("category", 90);
  const slug = text("slug", 140);
  if (!title) errors.title = "Enter an event title.";
  if (!category) errors.category = "Enter a category.";
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) errors.slug = "Use lowercase letters, numbers and single hyphens.";
  const short = text("short_description", 500);
  const description = text("description", 20000);
  if (releasing && !short) errors.short_description = "Add an event summary before release.";
  if (releasing && !description) errors.description = "Add the event description before release.";
  const starts = date("starts_at"), ends = date("ends_at");
  const venue = text("venue");
  if (releasing && !starts) errors.starts_at = "Enter the confirmed start time.";
  if (releasing && !ends) errors.ends_at = "Enter the confirmed end time.";
  if (releasing && !venue) errors.venue = "Enter the confirmed venue.";
  if (ends && (!starts || Date.parse(ends) <= Date.parse(starts))) errors.ends_at = "End must follow the start.";
  const registration = registrationValues(form,current,releasing,errors);
  const release = status === "scheduled" ? date("published_at")
    : status === "published" ? (current?.publication_status === "published" && current.published_at &&
      Date.parse(current.published_at) <= now ? current.published_at : new Date(now).toISOString()) : null;
  if (status === "scheduled" && (!release || Date.parse(release) <= now)) {
    errors.published_at = "Choose a future release time or publish now.";
  }
  const expiry = releasing ? date("expires_at") : null;
  if (expiry && (Date.parse(expiry) <= now || (release && Date.parse(expiry) <= Date.parse(release)))) {
    errors.expires_at = "Expiry must be in the future and after publication.";
  }
  const file = form.get("poster");
  const upload = file instanceof File && (file.name || file.size) ? file : null;
  if (upload && (!upload.size || upload.size > posterLimit || !posterTypes.includes(upload.type))) {
    errors.poster = "Choose a JPEG, PNG or WebP up to 5 MB.";
  }
  const keep = form.get("remove_poster") !== "yes" && current?.poster_path;
  const alt = text("poster_alt", 300);
  if (releasing && (upload || keep) && !alt) errors.poster_alt = "Describe the event poster.";
  const values = {
    title, category, slug, short_description: short, description: description || null,
    is_featured: form.has("is_featured"), poster_alt: upload || keep ? alt || null : null,
    starts_at: starts, ends_at: ends, venue: venue || null,
    schedule_override: option("schedule_override", ["postponed", "cancelled"]),
    schedule_changed: form.has("schedule_changed"), ...registration, eligibility: text("eligibility", 3000) || null,
    rules: entries("rules"), prizes: entries("prizes"),
    coordinator_name: text("coordinator_name") || null, coordinator_contact: text("coordinator_contact") || null,
    publication_status: status, published_at: release, expires_at: expiry,
  };
  return { values, errors, upload, original: keep || null };
}
